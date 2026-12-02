/**
 * CLI gate verdict vs the denominator-honesty check (review PT-1).
 *
 * A cherry-picked denominator is a failing verdict with its own message, even
 * when the weighted score clears the tier threshold. `runCoverage` is replaced
 * so the test controls the denominator result and the coverage summary.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const runCoverageMock = vi.hoisted(() => vi.fn());

vi.mock('@esthernandez/vibe-test', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@esthernandez/vibe-test')>();
  return {
    ...actual,
    coverage: { ...actual.coverage, runCoverage: runCoverageMock },
  };
});

import { runGateCommand } from '../src/commands/gate.js';

const FIXTURE_SRC = join(__dirname, '..', '..', 'vibe-test', 'tests', 'fixtures', 'minimal-spa');

function coverageResult(isCherryPicked: boolean): Record<string, unknown> {
  return {
    framework: 'c8-standalone',
    adapter_proposal: null,
    adapter_accepted: false,
    c8_result: null,
    denominator: {
      is_cherry_picked: isCherryPicked,
      reported_files: isCherryPicked ? 1 : 41,
      actual_source_files: 41,
      coverage_ratio: isCherryPicked ? 1 / 41 : 1,
      missing_files: [],
      indeterminate: false,
    },
    // 95% lines: weighted score 95, above the `internal` threshold.
    summary: { lines: 95, statements: 95, functions: 95, branches: 95 },
    reported_files: [],
    measured_at: new Date().toISOString(),
  };
}

function captureOutput(): { text: () => string; restore: () => void } {
  let text = '';
  const origOut = process.stdout.write.bind(process.stdout);
  const origErr = process.stderr.write.bind(process.stderr);
  const sink = (chunk: string | Uint8Array): boolean => {
    text += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    return true;
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (process.stdout as any).write = sink;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (process.stderr as any).write = sink;
  return {
    text: () => text,
    restore: () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (process.stdout as any).write = origOut;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (process.stderr as any).write = origErr;
    },
  };
}

describe('CLI: gate verdict reacts to a cherry-picked denominator', () => {
  let tmp: string;
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'vt-cli-gate-den-'));
    cpSync(FIXTURE_SRC, tmp, { recursive: true });
    runCoverageMock.mockReset();
  });
  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  it('fails (exit 1) with its own error when the denominator is cherry-picked and the score clears the threshold', async () => {
    runCoverageMock.mockResolvedValue(coverageResult(true));
    const out = captureOutput();
    let result;
    try {
      result = await runGateCommand({ cwd: tmp, ci: true, tier: 'internal' });
    } finally {
      out.restore();
    }
    expect(runCoverageMock).toHaveBeenCalledTimes(1);
    expect(result.weightedScore).toBe(95);
    expect(result.threshold).toBeLessThan(95);
    expect(result.passed).toBe(false);
    expect(result.exitCode).toBe(1);
    expect(out.text()).toMatch(/::error::gate failed: coverage denominator cherry-picked/);
    expect(out.text()).not.toMatch(/gate passed/);
  });

  it('fails (exit 1) with its own error when the denominator is indeterminate (zero source files) and the score clears the threshold', async () => {
    const indeterminate = coverageResult(false);
    indeterminate.denominator = {
      is_cherry_picked: false,
      reported_files: 0,
      actual_source_files: 0,
      coverage_ratio: 0,
      missing_files: [],
      indeterminate: true,
    };
    runCoverageMock.mockResolvedValue(indeterminate);
    const out = captureOutput();
    let result;
    try {
      result = await runGateCommand({ cwd: tmp, ci: true, tier: 'internal' });
    } finally {
      out.restore();
    }
    expect(result.weightedScore).toBe(95);
    expect(result.passed).toBe(false);
    expect(result.exitCode).toBe(1);
    expect(out.text()).toMatch(/::error::gate failed: coverage denominator indeterminate/);
    expect(out.text()).not.toMatch(/gate passed/);
  });

  it('still passes (exit 0) when the denominator is honest and the score clears the threshold', async () => {
    runCoverageMock.mockResolvedValue(coverageResult(false));
    const out = captureOutput();
    let result;
    try {
      result = await runGateCommand({ cwd: tmp, ci: true, tier: 'internal' });
    } finally {
      out.restore();
    }
    expect(result.passed).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(out.text()).toMatch(/gate passed/);
    expect(out.text()).not.toMatch(/cherry-picked/);
  });
});
