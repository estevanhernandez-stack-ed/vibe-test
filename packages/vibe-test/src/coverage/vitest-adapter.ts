/**
 * Vitest adapter — proposes a diff that adds `coverage.all = true` to the
 * builder's coverage command so every source file lands in the denominator.
 *
 * Two proposal shapes, in priority order:
 * 1. If `vitest.config.(ts|js|mjs)` exists and has a `coverage` block, propose
 *    an inline edit that adds `all: true`.
 * 2. Otherwise, propose appending `--coverage.all` to the `test:coverage` (or
 *    equivalent) script in `package.json`.
 *
 * vitest 4 removed `coverage.all` and ignores the flag without an error. There
 * the proposal is `coverage.include`, which adds files that no test imports.
 *
 * This module emits a *diff string* — textual, human-readable, ready to paste
 * into a PR. It does NOT apply the diff; builder opt-in is mandatory.
 */

import { promises as fs } from 'node:fs';
import { join } from 'node:path';

export interface AdapterProposal {
  framework: 'vitest' | 'jest';
  diff: string;
  /** Target file the diff applies to. */
  target: string;
  /** Whether the builder has opted in to apply. SKILL sets this after prompting. */
  applied?: boolean;
  /** Builder decision: true = applied, false = declined, undefined = pending. */
  accepted?: boolean;
}

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await fs.readFile(path, 'utf8');
  } catch {
    return null;
  }
}

const INCLUDE_GLOB = 'src/**/*.{js,jsx,ts,tsx,vue,svelte}';

/** The declared vitest major, or null when package.json does not say. */
async function vitestMajor(rootPath: string): Promise<number | null> {
  try {
    const pkg = JSON.parse((await readIfExists(join(rootPath, 'package.json'))) ?? '{}') as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const range = pkg.devDependencies?.vitest ?? pkg.dependencies?.vitest;
    const major = /\d+/.exec(range ?? '');
    return major ? Number(major[0]) : null;
  } catch {
    return null;
  }
}

export async function proposeVitestCoverageAll(rootPath: string): Promise<AdapterProposal | null> {
  const usesInclude = ((await vitestMajor(rootPath)) ?? 0) >= 4;
  const setting = usesInclude ? `include: ['${INCLUDE_GLOB}']` : 'all: true';
  const flag = usesInclude ? `--coverage.include='${INCLUDE_GLOB}'` : '--coverage.all';
  const flagName = usesInclude ? '--coverage.include' : '--coverage.all';
  const configCandidates = ['vitest.config.ts', 'vitest.config.js', 'vitest.config.mjs'];
  for (const name of configCandidates) {
    const path = join(rootPath, name);
    const content = await readIfExists(path);
    if (!content) continue;
    const adapted = usesInclude
      ? /coverage\s*:\s*\{[^}]*\binclude\s*:/.test(content)
      : /\ball\s*:\s*true\b/.test(content);
    if (adapted) {
      return {
        framework: 'vitest',
        target: path,
        diff: `# already adapted — coverage.${usesInclude ? 'include' : 'all: true'} already set\n`,
      };
    }
    if (/coverage\s*:/.test(content)) {
      const diff =
        `--- a/${name}\n` +
        `+++ b/${name}\n` +
        `@@ coverage config @@\n` +
        `   coverage: {\n` +
        `+    ${setting},\n` +
        `     // ...existing keys preserved\n` +
        `   }\n`;
      return { framework: 'vitest', target: path, diff };
    }
    // No coverage block at all — propose adding one.
    const diff =
      `--- a/${name}\n` +
      `+++ b/${name}\n` +
      `@@ within defineConfig.test @@\n` +
      `   test: {\n` +
      `+    coverage: {\n` +
      `+      ${setting},\n` +
      `+      provider: 'v8',\n` +
      `+    },\n` +
      `     // ...\n` +
      `   }\n`;
    return { framework: 'vitest', target: path, diff };
  }

  // No config file — propose package.json script mutation.
  const pkgPath = join(rootPath, 'package.json');
  const pkgContent = await readIfExists(pkgPath);
  if (!pkgContent) return null;
  try {
    const pkg = JSON.parse(pkgContent) as { scripts?: Record<string, string> };
    const scripts = pkg.scripts ?? {};
    const target = scripts['test:coverage']
      ? 'test:coverage'
      : scripts['coverage']
        ? 'coverage'
        : null;
    if (!target) {
      return {
        framework: 'vitest',
        target: pkgPath,
        diff:
          '--- a/package.json\n+++ b/package.json\n' +
          '   "scripts": {\n' +
          `+    "test:coverage": "vitest run --coverage ${flag}",\n` +
          '   }\n',
      };
    }
    const existing = scripts[target] ?? '';
    if (existing.includes(flagName)) {
      return {
        framework: 'vitest',
        target: pkgPath,
        diff: `# already adapted — ${flagName} already present\n`,
      };
    }
    const proposed = existing.includes('--coverage') ? `${existing} ${flag}` : `${existing} --coverage ${flag}`;
    return {
      framework: 'vitest',
      target: pkgPath,
      diff:
        `--- a/package.json\n+++ b/package.json\n` +
        `   "scripts": {\n` +
        `-    "${target}": "${existing}",\n` +
        `+    "${target}": "${proposed}",\n` +
        `   }\n`,
    };
  } catch {
    return null;
  }
}
