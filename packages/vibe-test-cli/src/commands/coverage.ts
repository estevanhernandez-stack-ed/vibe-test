/**
 * `vibe-test coverage` — measure line coverage, deterministic only.
 *
 * The plugin SKILL has an adaptation-prompt UX (propose vitest config diff
 * with builder consent). The CLI doesn't — there's no human in CI to consent —
 * so it changes nothing: vitest projects run with vitest's own coverage flags,
 * all others run their test command under `c8 --all`.
 *
 * Outputs:
 *   - `<out>/coverage.json` — JSON sidecar with summary + reported files
 *   - stdout summary       — human-readable per-level numbers
 */

import { promises as fs } from 'node:fs';
import { join, resolve } from 'node:path';

import { coverage as coverageMod, scanner } from '@esthernandez/vibe-test';

import { detectCiContext, emitNotice, emitError } from '../stdout-protocol.js';
import { measureProject, outputTail } from './measure.js';

export interface CoverageCommandOptions {
  out?: string;
  cwd?: string;
  ci?: boolean;
  /** Override the test command. Defaults to `npm test`. */
  testCommand?: string;
}

export interface CoverageCommandResult {
  exitCode: number;
  jsonPath: string | null;
  weightedScore: number | null;
}

const DEFAULT_OUT = 'docs/vibe-test';

export async function runCoverageCommand(options: CoverageCommandOptions = {}): Promise<CoverageCommandResult> {
  const cwd = resolve(options.cwd ?? process.cwd());
  const outDir = resolve(cwd, options.out ?? DEFAULT_OUT);
  const ctx = detectCiContext(options.ci);

  let result;
  try {
    const inventory = await scanner.scan(cwd, null);
    result = await measureProject(cwd, inventory, options.testCommand);
  } catch (err) {
    emitError(
      `coverage: the run failed: ${err instanceof Error ? err.message : String(err)}`,
      ctx,
    );
    return { exitCode: 2, jsonPath: null, weightedScore: null };
  }

  await fs.mkdir(outDir, { recursive: true });
  const jsonPath = join(outDir, 'coverage.json');
  await fs.writeFile(jsonPath, JSON.stringify(result, null, 2), 'utf8');

  let weightedScore: number | null = null;
  if (result.summary) {
    // Build per-level coverage from the c8 summary — CLI uses lines as a coarse proxy
    // for each level since we don't have the SKILL's per-test-level mapping.
    const linesPct = result.summary.lines;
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
      tier: 'internal',
    });
    weightedScore = score.score;
  }

  process.stdout.write(`Coverage summary (CLI deterministic):\n`);
  if (result.summary) {
    const s = result.summary;
    process.stdout.write(
      `  lines=${s.lines.toFixed(2)}%  statements=${s.statements.toFixed(2)}%  functions=${s.functions.toFixed(2)}%  branches=${s.branches.toFixed(2)}%\n`,
    );
    if (weightedScore !== null) {
      process.stdout.write(`  weighted score (lines-as-proxy): ${weightedScore.toFixed(1)}\n`);
    }
  } else {
    process.stdout.write(`  (not measured)\n`);
  }
  process.stdout.write(
    `  denominator: reported=${result.denominator.reported_files} actual=${result.denominator.actual_source_files} cherry_picked=${result.denominator.is_cherry_picked}${result.denominator.indeterminate ? ' indeterminate=true (scanner found zero source files; not an honest denominator)' : ''}\n`,
  );

  if (!result.summary) {
    emitError(
      `coverage: could not be measured: ${result.c8_result?.error ?? 'nothing was measured'}`,
      ctx,
    );
    process.stderr.write(`${outputTail(result)}\n`);
    return { exitCode: 2, jsonPath, weightedScore: null };
  }
  if (result.c8_result?.tests_failed) {
    process.stdout.write('  the test command exited with an error, so these numbers may be low\n');
  }

  emitNotice(
    `coverage: lines=${result.summary.lines.toFixed(2)}% (json sidecar at ${jsonPath})`,
    ctx,
  );

  return { exitCode: 0, jsonPath, weightedScore };
}
