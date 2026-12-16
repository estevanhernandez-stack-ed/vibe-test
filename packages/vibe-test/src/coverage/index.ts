/**
 * Coverage public API.
 *
 * `runCoverage(command, adapter)` is the high-level entry point the coverage
 * SKILL calls. It orchestrates:
 *   1. framework adapter proposal (vitest or jest)
 *   2. a measured run: vitest's own coverage for vitest, c8 for the rest
 *   3. denominator-honesty check
 *   4. weighted-score application
 *
 * The full classify-and-report flow owns the adaptation-prompt UX — we return
 * a structured `Coverage` result which the SKILL renders.
 */

import { proposeVitestCoverageAll } from './vitest-adapter.js';
import { proposeJestCollectCoverageFrom } from './jest-adapter.js';
import { runC8, type MeasuredRun } from './c8-fallback.js';
import { includeGlobs, measurableFiles } from './coverage-report.js';
import { resolveVitestCommand, runVitestCoverage, type TestCommand } from './vitest-runner.js';
import type { ToolRunner } from './run-tool.js';
import { checkDenominator, type DenominatorCheckResult } from './denominator-check.js';
import { computeWeightedScore, type WeightedScoreInput, type WeightedScoreResult } from './weighted-score.js';
import type { AdapterProposal } from './vitest-adapter.js';

export { proposeVitestCoverageAll } from './vitest-adapter.js';
export { proposeJestCollectCoverageFrom } from './jest-adapter.js';
export { runC8, type C8Result, type MeasuredRun } from './c8-fallback.js';
export { resolveVitestCommand, runVitestCoverage } from './vitest-runner.js';
export { splitCommand } from './run-tool.js';
export { checkDenominator, type DenominatorCheckResult } from './denominator-check.js';
export {
  computeWeightedScore,
  weightedScore,
  LEVEL_WEIGHTS,
  TIER_THRESHOLDS,
  type WeightedScoreInput,
  type WeightedScoreResult,
  type PerLevelCoverage,
  type PerLevelApplicability,
} from './weighted-score.js';
export type { AdapterProposal } from './vitest-adapter.js';

export type SupportedFramework = 'vitest' | 'jest' | 'c8-standalone';

export interface CoverageCommandInput {
  /** Framework to run; if `auto`, caller should pre-detect and pass `'vitest' | 'jest' | 'c8-standalone'`. */
  framework: SupportedFramework;
  /** Project root. */
  cwd: string;
  /**
   * Builder decision on the adaptation proposal. `true` returns the proposal
   * and measures nothing: the caller applies the diff and runs the command.
   * `false` and `null` measure without changing the project.
   */
  adapterAccepted: boolean | null;
  /**
   * Actual source files found by the scanner — fed into denominator-check so
   * we can flag cherry-picking.
   */
  actualSourceFiles: string[];
  /**
   * Test command to measure. Without one, a vitest project runs its `test`
   * script and every other project is not measured.
   */
  c8TestCommand?: TestCommand;
  /** Replaces the child process in tests. */
  runner?: ToolRunner;
}

export interface Coverage {
  framework: SupportedFramework;
  adapter_proposal: AdapterProposal | null;
  adapter_accepted: boolean | null;
  /** Which tool measured. Null when nothing ran. */
  measured_with: 'vitest' | 'c8' | null;
  /** The measured run. The name predates the vitest runner. */
  c8_result: MeasuredRun | null;
  denominator: DenominatorCheckResult;
  summary: {
    lines: number;
    statements: number;
    functions: number;
    branches: number;
  } | null;
  /** Raw reported files from the coverage tool. */
  reported_files: string[];
  measured_at: string;
}

export async function runCoverage(input: CoverageCommandInput): Promise<Coverage> {
  let proposal: AdapterProposal | null = null;
  if (input.framework === 'vitest') {
    proposal = await proposeVitestCoverageAll(input.cwd);
  } else if (input.framework === 'jest') {
    proposal = await proposeJestCollectCoverageFrom(input.cwd);
  }

  const sourceFiles = measurableFiles(input.actualSourceFiles, input.cwd);
  const include = includeGlobs(sourceFiles, input.cwd);
  const runner = input.runner ? { runner: input.runner } : {};
  let measured: MeasuredRun | null = null;
  let measuredWith: Coverage['measured_with'] = null;
  if (input.adapterAccepted !== true) {
    const vitest =
      input.framework === 'vitest'
        ? await resolveVitestCommand(input.cwd, input.c8TestCommand)
        : null;
    if (vitest) {
      measuredWith = 'vitest';
      measured = await runVitestCoverage({ cwd: input.cwd, include, command: vitest, ...runner });
    } else if (input.c8TestCommand) {
      measuredWith = 'c8';
      measured = await runC8({ ...input.c8TestCommand, cwd: input.cwd, include, ...runner });
    }
  }

  const reported = measured?.reported_files ?? [];
  const denominator = checkDenominator({ reportedFiles: reported, actualSourceFiles: sourceFiles });

  return {
    framework: input.framework,
    adapter_proposal: proposal,
    adapter_accepted: input.adapterAccepted,
    measured_with: measuredWith,
    c8_result: measured,
    denominator,
    summary: measured?.summary ?? null,
    reported_files: reported,
    measured_at: new Date().toISOString(),
  };
}

/** Convenience — apply the locked weighted-score formula over a per-level coverage map. */
export function scoreFromCoverage(
  input: WeightedScoreInput,
): WeightedScoreResult {
  return computeWeightedScore(input);
}
