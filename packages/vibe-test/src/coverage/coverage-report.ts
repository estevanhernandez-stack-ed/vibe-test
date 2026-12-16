/**
 * Reads the `json-summary` report that c8 and vitest write to disk, and picks
 * the files a coverage tool can be asked to measure.
 *
 * The report is a file. Neither tool prints it to stdout.
 */

import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';

export interface CoverageSummary {
  lines: number;
  statements: number;
  functions: number;
  branches: number;
}

export interface CoverageReport {
  summary: CoverageSummary | null;
  files: string[];
}

export function parseJsonSummary(text: string): CoverageReport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { summary: null, files: [] };
  }
  if (!parsed || typeof parsed !== 'object') return { summary: null, files: [] };
  const report = parsed as Record<string, unknown>;
  const total = report.total as Record<string, { pct?: unknown }> | undefined;
  // istanbul writes "Unknown" when there was nothing to count.
  const pct = (key: string): number => {
    const value = total?.[key]?.pct;
    return typeof value === 'number' ? value : 0;
  };
  return {
    summary: total
      ? {
          lines: pct('lines'),
          statements: pct('statements'),
          functions: pct('functions'),
          branches: pct('branches'),
        }
      : null,
    files: Object.keys(report).filter((key) => key !== 'total'),
  };
}

/**
 * Run `body` with an empty report folder, then read the report it wrote. The
 * folder is outside the project, so a run never touches the project's own
 * `coverage/`.
 */
export async function withReportDir<T>(
  body: (reportDir: string) => Promise<T>,
): Promise<{ result: T; report: CoverageReport }> {
  const reportDir = await fs.mkdtemp(join(tmpdir(), 'vibe-test-coverage-'));
  try {
    const result = await body(reportDir);
    const text = await fs
      .readFile(join(reportDir, 'coverage-summary.json'), 'utf8')
      .catch(() => '');
    return { result, report: parseJsonSummary(text) };
  } finally {
    await fs.rm(reportDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Files c8 and vitest leave out of a report by default. */
const NOT_MEASURED: RegExp[] = [
  /(^|\/)(tests?|__tests__|__mocks__|e2e|cypress)\//,
  /\.d\.[cm]?ts$/,
  /\.config\.[cm]?[jt]sx?$/,
  /(^|\/)\.[^/]+$/,
];

const toRelative = (file: string, cwd: string): string =>
  (isAbsolute(file) ? relative(cwd, file) : file).replace(/\\/g, '/');

/** Drop test support files, type declarations and tool configs. */
export function measurableFiles(files: string[], cwd: string): string[] {
  return files.filter((file) => !NOT_MEASURED.some((re) => re.test(toRelative(file, cwd))));
}

/**
 * Globs that cover the given source files: one per top-level folder, plus the
 * root files by name. They keep build output out of the report and put source
 * files that no test imports into it.
 */
export function includeGlobs(files: string[], cwd: string): string[] {
  const globs = new Set<string>();
  for (const file of files) {
    const rel = toRelative(file, cwd);
    const slash = rel.indexOf('/');
    globs.add(slash === -1 ? rel : `${rel.slice(0, slash)}/**/*.{js,cjs,mjs,jsx,ts,cts,mts,tsx,vue,svelte}`);
  }
  return [...globs].sort();
}
