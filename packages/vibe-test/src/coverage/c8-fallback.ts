/**
 * c8 fallback: runs the project's test command under `npx c8 --all` and reads
 * the `json-summary` report it writes.
 *
 * c8 works for node:test, mocha and jest. It reads 0% for vitest, which runs
 * transformed modules that c8 cannot map back to source. See `vitest-runner.ts`.
 */

import { withReportDir, type CoverageSummary } from './coverage-report.js';
import { runTool, type ToolRun, type ToolRunner } from './run-tool.js';

export interface C8Input {
  /** Command to run under c8 (e.g., `npm` or `jest`). */
  command: string;
  /** Arguments passed to the wrapped command. */
  args?: string[];
  cwd: string;
  /** Globs to measure. Empty means c8's own default. */
  include?: string[];
  /** Extra c8 args. */
  c8ExtraArgs?: string[];
  /** Timeout (ms). Default 5 minutes. */
  timeoutMs?: number;
  /** Injection point for tests. Replaces the child process. */
  runner?: ToolRunner;
}

export type C8Summary = CoverageSummary;

export interface MeasuredRun {
  /** True when the tests passed and a report was read. */
  ok: boolean;
  summary: CoverageSummary | null;
  /** True when a report was read but the test command exited non-zero. */
  tests_failed: boolean;
  /** Why there is no report. Null when there is one. */
  error: string | null;
  stdoutText: string;
  stderrText: string;
  /** Files in the report (for denominator-check). */
  reported_files: string[];
}

export type C8Result = MeasuredRun;

/** Combine a finished process and the report it left behind. */
export function toMeasuredRun(
  run: ToolRun,
  report: { summary: CoverageSummary | null; files: string[] },
  noReportReason: string,
): MeasuredRun {
  const measured = report.summary !== null && run.failure === null;
  return {
    ok: measured && run.exitCode === 0,
    summary: measured ? report.summary : null,
    tests_failed: measured && run.exitCode !== 0,
    error: measured ? null : (run.failure ?? `${noReportReason} (exit code ${run.exitCode})`),
    stdoutText: run.stdout,
    stderrText: run.stderr,
    reported_files: measured ? report.files : [],
  };
}

export async function runC8(input: C8Input): Promise<C8Result> {
  const { result, report } = await withReportDir((reportDir) =>
    (input.runner ?? runTool)(
      'npx',
      [
        '--yes',
        'c8',
        '--all',
        '--reporter',
        'json-summary',
        '--reports-dir',
        reportDir,
        ...(input.include ?? []).flatMap((glob) => ['--include', glob]),
        ...(input.c8ExtraArgs ?? []),
        '--',
        input.command,
        ...(input.args ?? []),
      ],
      { cwd: input.cwd, ...(input.timeoutMs ? { timeoutMs: input.timeoutMs } : {}) },
    ),
  );
  return toMeasuredRun(result, report, 'c8 wrote no coverage report');
}
