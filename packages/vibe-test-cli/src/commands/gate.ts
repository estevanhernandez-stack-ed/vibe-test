/**
 * `vibe-test gate` — runs audit + coverage + threshold check.
 *
 * Exit codes per spec Component Areas > Gate:
 *   0 — pass (weighted score ≥ tier threshold, no harness breaks)
 *   1 — threshold breach, a failed test command, or a cherry-picked or
 *       indeterminate coverage denominator at any score (real failure to
 *       investigate)
 *   2 — tool error: coverage could not be measured, so there is no verdict
 *
 * In CI mode (`GITHUB_ACTIONS=true` OR `--ci`):
 *   - emits `::error::` / `::warning::` / `::notice::` annotations
 *   - appends a markdown summary block to `$GITHUB_STEP_SUMMARY` when set
 */

import { relative, resolve } from 'node:path';

import { coverage as coverageMod, scanner } from '@esthernandez/vibe-test';

import {
  detectCiContext,
  emitError,
  emitNotice,
  emitWarning,
  appendStepSummary,
} from '../stdout-protocol.js';
import { measureProject, outputTail } from './measure.js';

export interface GateCommandOptions {
  cwd?: string;
  ci?: boolean;
  /** Override tier threshold lookup. */
  tier?: 'prototype' | 'internal' | 'public-facing' | 'customer-facing-saas' | 'regulated';
  testCommand?: string;
}

export interface GateCommandResult {
  exitCode: number;
  passed: boolean;
  weightedScore: number | null;
  threshold: number | null;
}

export async function runGateCommand(options: GateCommandOptions = {}): Promise<GateCommandResult> {
  const cwd = resolve(options.cwd ?? process.cwd());
  const ctx = detectCiContext(options.ci);
  const tier = options.tier ?? 'internal';

  let inventory;
  try {
    inventory = await scanner.scan(cwd, null);
  } catch (err) {
    emitError(
      `gate: scan failed: ${err instanceof Error ? err.message : String(err)}`,
      ctx,
    );
    return { exitCode: 2, passed: false, weightedScore: null, threshold: null };
  }

  let coverageResult;
  try {
    coverageResult = await measureProject(cwd, inventory, options.testCommand);
  } catch (err) {
    emitError(
      `gate: coverage step failed (treating as tool-error, exit 2): ${err instanceof Error ? err.message : String(err)}`,
      ctx,
    );
    return { exitCode: 2, passed: false, weightedScore: null, threshold: null };
  }

  // No report means no verdict. A score of 0 here would look like a real result.
  if (!coverageResult.summary) {
    const reason = coverageResult.c8_result?.error ?? 'nothing was measured';
    emitError(`gate: coverage could not be measured: ${reason}`, ctx);
    process.stderr.write(`${outputTail(coverageResult)}\n`);
    await appendStepSummary(
      `## Vibe Test gate — NO VERDICT\n\nCoverage could not be measured: ${reason}\n`,
      ctx,
    );
    return { exitCode: 2, passed: false, weightedScore: null, threshold: null };
  }
  const testsFailed = coverageResult.c8_result?.tests_failed === true;

  // Harness-break detection — a cherry-picked denominator fails the gate below,
  // whatever the score.
  const cherryPicked = coverageResult.denominator.is_cherry_picked;
  if (cherryPicked) {
    emitWarning(
      `gate: coverage denominator cherry-picked — reported=${coverageResult.denominator.reported_files}, actual=${coverageResult.denominator.actual_source_files}`,
      ctx,
    );
  }

  const linesPct = coverageResult.summary.lines;
  const score = coverageMod.scoreFromCoverage({
    perLevel: {
      smoke: linesPct,
      behavioral: linesPct,
      edge: linesPct,
      integration: linesPct,
      performance: linesPct,
    },
    applicability: {
      smoke: true,
      behavioral: true,
      edge: true,
      integration: false,
      performance: false,
    },
    tier,
  });

  // Zero source files found: the denominator is indeterminate, not honest.
  const indeterminate = coverageResult.denominator.indeterminate === true;
  const passed = score.passes && !cherryPicked && !indeterminate && !testsFailed;
  const exitCode = passed ? 0 : 1;

  // Step summary (markdown for CI-side visibility).
  const summary = [
    `## Vibe Test gate — ${passed ? 'PASS' : 'FAIL'}`,
    '',
    `- tier: \`${tier}\``,
    `- weighted score: \`${score.score.toFixed(1)}\``,
    `- threshold: \`${score.threshold}\``,
    `- lines covered: \`${linesPct.toFixed(2)}%\``,
    `- test command: \`${testsFailed ? 'failed' : 'passed'}\``,
    `- cherry-picked denominator: \`${coverageResult.denominator.is_cherry_picked}\``,
    '',
  ].join('\n');
  await appendStepSummary(summary, ctx);

  if (passed) {
    emitNotice(
      `gate passed: weighted score ${score.score.toFixed(1)} >= threshold ${score.threshold} for tier ${tier}`,
      ctx,
    );
  } else {
    if (testsFailed) {
      emitError(
        'gate failed: the test command exited with an error (failing tests, or a coverage threshold of its own)',
        ctx,
      );
      process.stderr.write(`${outputTail(coverageResult)}\n`);
    }
    if (cherryPicked) {
      emitError(
        `gate failed: coverage denominator cherry-picked — ${coverageResult.denominator.reported_files} reported vs ${coverageResult.denominator.actual_source_files} source files; weighted score ${score.score.toFixed(1)} is not trusted`,
        ctx,
      );
    }
    if (indeterminate) {
      emitError(
        `gate failed: coverage denominator indeterminate — the scanner found zero source files; weighted score ${score.score.toFixed(1)} is not trusted`,
        ctx,
      );
    }
    if (!score.passes) {
      emitError(
        `gate failed: weighted score ${score.score.toFixed(1)} < threshold ${score.threshold} for tier ${tier}`,
        ctx,
      );
    }
  }

  // Local diagnostic banner (non-CI gets a bit more prose).
  if (!ctx.active) {
    process.stdout.write(
      `\nGate result: ${passed ? 'PASS' : 'FAIL'} (score ${score.score.toFixed(1)} vs threshold ${score.threshold})\n`,
    );
    if (cherryPicked) {
      process.stdout.write(
        `Coverage denominator is cherry-picked: the coverage report measured ${coverageResult.denominator.reported_files} file(s) against ${coverageResult.denominator.actual_source_files} source file(s). The gate fails until every source file is in the denominator. Check the project's own coverage \`exclude\` setting.\n`,
      );
      const missing = coverageResult.denominator.missing_files;
      for (const file of missing.slice(0, 10)) {
        process.stdout.write(`  missing: ${relative(cwd, file)}\n`);
      }
      if (missing.length > 10) process.stdout.write(`  and ${missing.length - 10} more\n`);
    }
    if (indeterminate) {
      process.stdout.write(
        `Coverage denominator is indeterminate: the scanner found zero source files, so the score was measured against nothing. The gate fails until the scanner can see the project's source.\n`,
      );
    }
    if (!score.passes) {
      process.stdout.write(
        `What it would take to pass: lift weighted score by ${(score.threshold - score.score).toFixed(1)} points. Run \`/vibe-test:audit\` for per-level gap rationale, or \`/vibe-test:generate\` to start closing the gap.\n`,
      );
    }
  }

  return { exitCode, passed, weightedScore: score.score, threshold: score.threshold };
}
