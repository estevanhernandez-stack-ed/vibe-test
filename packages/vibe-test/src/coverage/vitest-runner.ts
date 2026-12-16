/**
 * Measures a vitest project with vitest's own coverage. c8 reads 0% there.
 *
 * Every setting is a command-line flag, so the project's config stays as it is.
 * The project needs a coverage provider (`@vitest/coverage-v8` or
 * `@vitest/coverage-istanbul`) in its own dependencies.
 */

import { promises as fs } from 'node:fs';
import { join } from 'node:path';

import { toMeasuredRun, type MeasuredRun } from './c8-fallback.js';
import { withReportDir } from './coverage-report.js';
import { runTool, type ToolRunner } from './run-tool.js';

export interface TestCommand {
  command: string;
  args?: string[];
}

export interface VitestInput {
  cwd: string;
  include: string[];
  /** From `resolveVitestCommand`. */
  command: TestCommand;
  timeoutMs?: number;
  runner?: ToolRunner;
}

/** True when flags appended to the `test` script reach vitest. */
export function testScriptEndsInVitest(script: string | undefined): boolean {
  const last = (script ?? '').split(/&&|\|\||;/).pop() ?? '';
  return /(^|\s)vitest(\s|$)/.test(last) && !/[|<>]/.test(last);
}

async function readScripts(cwd: string): Promise<Record<string, unknown>> {
  try {
    const raw = await fs.readFile(join(cwd, 'package.json'), 'utf8');
    return (JSON.parse(raw) as { scripts?: Record<string, unknown> }).scripts ?? {};
  } catch {
    return {};
  }
}

/**
 * Pick a command that accepts vitest flags at its end.
 *
 * With no explicit command: the `test` script when it ends in vitest, else
 * `npx vitest run`. With one: that command, or null when it does not end in
 * vitest, and the caller wraps it with c8.
 */
export async function resolveVitestCommand(
  cwd: string,
  explicit?: TestCommand,
): Promise<TestCommand | null> {
  const scripts = await readScripts(cwd);
  const endsInVitest = (name: string | undefined): boolean => {
    const script = name === undefined ? undefined : scripts[name];
    return testScriptEndsInVitest(typeof script === 'string' ? script : undefined);
  };
  if (!explicit) {
    return endsInVitest('test')
      ? { command: 'npm', args: ['test', '--'] }
      : { command: 'npx', args: ['--no-install', 'vitest', 'run'] };
  }
  const args = explicit.args ?? [];
  if (explicit.command === 'vitest') return { command: 'npx', args: ['--no-install', 'vitest', ...args] };
  if (args.includes('vitest')) return explicit;
  if (explicit.command !== 'npm') return null;
  const name = args[0] === 'run' ? args[1] : args[0] === 'test' ? 'test' : undefined;
  if (!endsInVitest(name)) return null;
  return args.includes('--') ? explicit : { command: 'npm', args: [...args, '--'] };
}

export async function runVitestCoverage(input: VitestInput): Promise<MeasuredRun> {
  const { result, report } = await withReportDir((reportDir) =>
    (input.runner ?? runTool)(
      input.command.command,
      [
        ...(input.command.args ?? []),
        '--coverage.enabled=true',
        '--coverage.reporter=json-summary',
        '--coverage.reportOnFailure=true',
        `--coverage.reportsDirectory=${reportDir}`,
        ...input.include.map((glob) => `--coverage.include=${glob}`),
      ],
      { cwd: input.cwd, ...(input.timeoutMs ? { timeoutMs: input.timeoutMs } : {}) },
    ),
  );
  const missing = /@vitest\/coverage-(v8|istanbul)/.exec(`${result.stdout}\n${result.stderr}`);
  return toMeasuredRun(
    result,
    report,
    missing
      ? `vitest has no coverage provider. Add ${missing[0]} to devDependencies, in the same major version as vitest`
      : 'vitest wrote no coverage report',
  );
}
