/**
 * How coverage is measured: which command runs, where the report is read, and
 * what a run without a report means. The runner is replaced; the CLI package
 * has the tests that start real tools.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runC8 } from '../../../src/coverage/c8-fallback.js';
import { includeGlobs, measurableFiles, parseJsonSummary } from '../../../src/coverage/coverage-report.js';
import { resolveTool, splitCommand, type ToolRun, type ToolRunner } from '../../../src/coverage/run-tool.js';
import { resolveVitestCommand, runVitestCoverage } from '../../../src/coverage/vitest-runner.js';
import { runCoverage } from '../../../src/coverage/index.js';

const SUMMARY = {
  total: { lines: { pct: 80 }, statements: { pct: 81 }, functions: { pct: 82 }, branches: { pct: 'Unknown' } },
  '/app/src/a.ts': {},
};

/** A runner that writes the report where the arguments say, then returns `run`. */
function fakeRunner(report: unknown, run: Partial<ToolRun> = {}) {
  const calls: string[][] = [];
  const runner: ToolRunner = async (command, args) => {
    calls.push([command, ...args]);
    const flag = args.indexOf('--reports-dir');
    const vitest = args.find((a) => a.startsWith('--coverage.reportsDirectory='));
    const dir = flag === -1 ? vitest!.split('=')[1]! : args[flag + 1]!;
    if (report) writeFileSync(join(dir, 'coverage-summary.json'), JSON.stringify(report));
    return { exitCode: 0, stdout: '', stderr: '', failure: null, ...run };
  };
  return { runner, calls };
}

describe('c8 run', () => {
  it('reads the report file, not stdout', async () => {
    const { runner, calls } = fakeRunner(SUMMARY, { stdout: '{"total":{"lines":{"pct":1}}}' });
    const run = await runC8({ command: 'npm', args: ['test'], cwd: '/app', include: ['src/**'], runner });
    expect(run).toMatchObject({ ok: true, tests_failed: false, error: null, reported_files: ['/app/src/a.ts'] });
    expect(run.summary).toEqual({ lines: 80, statements: 81, functions: 82, branches: 0 });
    expect(calls[0]).toContain('json-summary');
    expect(calls[0]!.slice(-3)).toEqual(['--', 'npm', 'test']);
  });

  it('keeps the numbers when the tests fail, and says they failed', async () => {
    const { runner } = fakeRunner(SUMMARY, { exitCode: 1 });
    const run = await runC8({ command: 'npm', args: ['test'], cwd: '/app', runner });
    expect(run).toMatchObject({ ok: false, tests_failed: true, error: null });
    expect(run.summary?.lines).toBe(80);
  });

  it('reports no summary when there is no report', async () => {
    const run = await runC8({ command: 'x', cwd: '/app', runner: fakeRunner(null, { exitCode: 1 }).runner });
    expect(run.summary).toBeNull();
    expect(run.error).toMatch(/no coverage report.*exit code 1/);
    const dead = await runC8({
      command: 'x',
      cwd: '/app',
      runner: fakeRunner(null, { exitCode: null, failure: 'could not start `npx`' }).runner,
    });
    expect(dead.error).toBe('could not start `npx`');
  });

  it('rejects text that is not a report', () => {
    expect(parseJsonSummary('no json').summary).toBeNull();
    expect(parseJsonSummary('{"a.ts":{}}')).toEqual({ summary: null, files: ['a.ts'] });
  });
});

describe('vitest run', () => {
  let dir: string;
  const scripts = (value: Record<string, string>) =>
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: value }));
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'vt-vitest-run-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('uses the test script when vitest is its last command', async () => {
    scripts({ test: 'tsc --noEmit && vitest --config x.ts' });
    expect(await resolveVitestCommand(dir)).toEqual({ command: 'npm', args: ['test', '--'] });
  });

  it('runs vitest directly when the script cannot take its flags', async () => {
    const direct = { command: 'npx', args: ['--no-install', 'vitest', 'run'] };
    for (const test of ['vitest run && echo done', 'vitest run | tee log', 'turbo test', '']) {
      scripts({ test });
      expect(await resolveVitestCommand(dir)).toEqual(direct);
    }
  });

  it('follows an explicit npm script and leaves other commands to c8', async () => {
    scripts({ unit: 'vitest run unit', old: 'mocha' });
    expect(await resolveVitestCommand(dir, { command: 'npm', args: ['run', 'unit'] })).toEqual({
      command: 'npm',
      args: ['run', 'unit', '--'],
    });
    expect(await resolveVitestCommand(dir, { command: 'npm', args: ['run', 'old'] })).toBeNull();
    expect(await resolveVitestCommand(dir, { command: 'mocha' })).toBeNull();
  });

  it('never wraps a vitest project in c8', async () => {
    scripts({ test: 'vitest run' });
    const { runner, calls } = fakeRunner(SUMMARY);
    const result = await runCoverage({
      framework: 'vitest',
      cwd: dir,
      adapterAccepted: false,
      actualSourceFiles: [join(dir, 'src', 'a.ts')],
      runner,
    });
    expect(result.measured_with).toBe('vitest');
    expect(calls[0]).not.toContain('c8');
    expect(calls[0]!.some((a) => a.startsWith('--coverage.include=src/**'))).toBe(true);
  });

  it('names the missing coverage provider', async () => {
    const { runner } = fakeRunner(null, {
      exitCode: 1,
      stderr: "MISSING DEPENDENCY Cannot find dependency '@vitest/coverage-v8'",
    });
    const run = await runVitestCoverage({ cwd: dir, include: [], command: { command: 'npx' }, runner });
    expect(run.error).toMatch(/Add @vitest\/coverage-v8 to devDependencies/);
  });
});

describe('what is measured', () => {
  it('drops files no coverage tool measures', () => {
    const files = ['src/a.ts', 'src/types.d.ts', 'vitest.config.ts', 'tests/setup.ts', '.eslintrc.cjs', 'src/C.vue'];
    expect(measurableFiles(files, '/app')).toEqual(['src/a.ts', 'src/C.vue']);
  });

  it('covers each source folder once and names root files', () => {
    const globs = includeGlobs(['src/a.ts', 'src/b/c.ts', 'server.js'], '/app');
    expect(globs).toHaveLength(2);
    expect(globs[0]).toBe('server.js');
    expect(globs[1]).toMatch(/^src\/\*\*\//);
  });
});

describe('starting tools', () => {
  it('runs npm tools through node on Windows only', () => {
    expect(resolveTool('npx', ['c8'], 'linux')).toEqual({ command: 'npx', args: ['c8'] });
    const win = resolveTool('npx', ['c8'], 'win32', () => 'C:/node/npm/bin');
    expect(win.command).toBe(process.execPath);
    expect(win.args[0]!.replace(/\\/g, '/')).toBe('C:/node/npm/bin/npx-cli.js');
    expect(win.args[1]).toBe('c8');
  });

  it('splits a command and refuses shell operators', () => {
    expect(splitCommand('node -e "a b"  --x=\'1 2\'')).toEqual(['node', '-e', 'a b', '--x=1 2']);
    expect(splitCommand('')).toEqual([]);
    expect(() => splitCommand('npm run a && npm run b')).toThrow(/shell operator/);
    expect(() => splitCommand('echo "x')).toThrow(/unclosed quote/);
  });
});
