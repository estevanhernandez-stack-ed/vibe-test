/**
 * The coverage run that `coverage` and `gate` share.
 *
 * vitest projects are measured with vitest's own coverage, all others with c8
 * around the test command (default `npm test`).
 */

import { coverage as coverageMod, type Coverage, type Inventory } from '@esthernandez/vibe-test';

export async function measureProject(
  cwd: string,
  inventory: Pick<Inventory, 'detection' | 'scanned_files'>,
  testCommand?: string,
): Promise<Coverage> {
  const [command, ...args] = coverageMod.splitCommand(testCommand ?? '');
  const isVitest = inventory.detection.test.includes('vitest');
  const explicit = command === undefined ? undefined : { command, args };
  const toRun = explicit ?? (isVitest ? undefined : { command: 'npm', args: ['test'] });
  return coverageMod.runCoverage({
    framework: isVitest ? 'vitest' : 'c8-standalone',
    cwd,
    adapterAccepted: false,
    actualSourceFiles: inventory.scanned_files,
    ...(toRun ? { c8TestCommand: toRun } : {}),
  });
}

/** The last lines a failed run printed, so a CI log shows the cause. */
export function outputTail(result: Coverage, lines = 15): string {
  const run = result.c8_result;
  if (!run) return '';
  return `${run.stdoutText}\n${run.stderrText}`
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .slice(-lines)
    .join('\n');
}
