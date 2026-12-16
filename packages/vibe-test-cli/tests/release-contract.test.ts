/**
 * The CI workflow the plugin writes names an exact CLI version. It must be the
 * version this package publishes.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { runCli } from '../src/index.js';

const pkgs = join(__dirname, '..', '..');
const json = (path: string) => JSON.parse(readFileSync(join(pkgs, path), 'utf8'));
const cliVersion: string = json('vibe-test-cli/package.json').version;

describe('release contract', () => {
  it('the CI template pins this CLI version', () => {
    const template = readFileSync(
      join(pkgs, 'vibe-test/skills/guide/templates/ci-stub.yml.template'),
      'utf8',
    );
    expect(template).toContain(`npx --yes @esthernandez/vibe-test-cli@${cliVersion} gate --ci`);
  });

  it('--version prints the package version', async () => {
    let text = '';
    const write = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((chunk: unknown) => ((text += String(chunk)), true)) as never;
    try {
      await runCli({ argv: ['node', 'vibe-test', '--version'] });
    } finally {
      process.stdout.write = write;
    }
    expect(text.trim()).toBe(cliVersion);
  });

  it('every plugin version field agrees', () => {
    const { version } = json('vibe-test/.claude-plugin/plugin.json');
    expect(json('vibe-test/package.json').version).toBe(version);
    const active = json('vibe-test/.claude-plugin/active-path.json');
    expect(active.version).toBe(version);
    expect(active.active_path.endsWith(`/${version}`)).toBe(true);
  });
});
