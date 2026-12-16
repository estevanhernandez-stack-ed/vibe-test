/**
 * The gate against real tools: npm, npx and c8 start, and c8 writes its report.
 *
 * Earlier tests replaced the child process with output that c8 never prints, so
 * they passed while the gate scored every project 0.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { runGateCommand } from '../src/commands/gate.js';

const TIMEOUT = 180_000;

describe('CLI: gate runs the project for real', () => {
  let dir: string;
  let output: string;

  const write = (path: string, text: string) => writeFileSync(join(dir, path), text);

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'vt-gate-real-'));
    mkdirSync(join(dir, 'src'));
    mkdirSync(join(dir, 'test'));
    mkdirSync(join(dir, 'dist'));
    write('package.json', JSON.stringify({ name: 'app', scripts: { test: 'node --test' } }));
    write('src/add.js', 'exports.add = (a, b) => a + b;\n');
    write('dist/bundle.js', 'exports.unused = () => 1;\n'.repeat(50));
    write(
      'test/add.test.js',
      "require('node:test')('add', () => require('node:assert').equal(require('../src/add.js').add(1, 2), 3));\n",
    );
    output = '';
    const sink = (chunk: unknown) => {
      output += String(chunk);
      return true;
    };
    vi.spyOn(process.stdout, 'write').mockImplementation(sink as never);
    vi.spyOn(process.stderr, 'write').mockImplementation(sink as never);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it('passes a fully covered project, and leaves build output out of the score', async () => {
    const result = await runGateCommand({ cwd: dir, tier: 'regulated' });
    expect(output).toContain('gate passed');
    expect(result).toMatchObject({ exitCode: 0, passed: true, weightedScore: 100 });
  }, TIMEOUT);

  it('fails on a source file no test imports', async () => {
    write('src/unused.js', 'exports.unused = (a) => {\n  const b = a * 2;\n  return b;\n};\n'.repeat(5));
    const result = await runGateCommand({ cwd: dir, tier: 'regulated' });
    expect(result.exitCode).toBe(1);
    expect(result.weightedScore).toBeLessThan(90);
  }, TIMEOUT);

  it('fails when a test fails, whatever the score', async () => {
    write('src/add.js', 'exports.add = (a, b) => a - b;\n');
    const result = await runGateCommand({ cwd: dir, tier: 'prototype' });
    expect(result).toMatchObject({ exitCode: 1, passed: false });
    expect(output).toContain('the test command exited with an error');
  }, TIMEOUT);

  it('gives no verdict when the command cannot start', async () => {
    const result = await runGateCommand({ cwd: dir, testCommand: 'no-such-tool-vt' });
    expect(result).toMatchObject({ exitCode: 2, weightedScore: null });
    expect(output).toContain('coverage could not be measured');
  }, TIMEOUT);
});
