/**
 * The scanner's source list is the denominator's source of truth (review PT-2).
 *
 *   - Single-file components (.vue, .svelte) count as source files even though
 *     they are not parsed.
 *   - Output-folder names (dist, build, coverage, out) are ignored only at the
 *     scan root and at a package root (a folder holding a package.json).
 *     node_modules and the listed dot-folders stay ignored at every depth.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

import { scan } from '../../../src/scanner/index.js';
import { checkDenominator } from '../../../src/coverage/denominator-check.js';

const VUE_FIXTURE = resolve(__dirname, '../../fixtures/vue-sfc-app');

function relList(root: string, files: string[]): string[] {
  return files.map((f) => relative(root, f).replace(/\\/g, '/')).sort();
}

describe('scan: single-file components count as source', () => {
  it('lists .vue components in scanned_files without parsing them', async () => {
    const inv = await scan(VUE_FIXTURE);
    expect(relList(VUE_FIXTURE, inv.scanned_files)).toEqual([
      'src/components/C1.vue',
      'src/components/C2.vue',
      'src/components/C3.vue',
      'src/components/C4.vue',
      'src/components/C5.vue',
      'src/format.js',
    ]);
    // Counted, not parsed: no parse errors, no components extracted from them.
    expect(inv.parse_errors).toEqual([]);
    expect(inv.components).toEqual([]);
  });

  it('one tested .js file and five untested .vue components is a cherry-picked denominator', async () => {
    const inv = await scan(VUE_FIXTURE);
    // The coverage tool measured only the one file the tests import.
    const res = checkDenominator({
      reportedFiles: [join(VUE_FIXTURE, 'src', 'format.js')],
      actualSourceFiles: inv.scanned_files,
    });
    expect(res.actual_source_files).toBe(6);
    expect(res.is_cherry_picked).toBe(true);
    expect(res.coverage_ratio).toBeCloseTo(1 / 6, 4);
    expect(res.missing_files).toHaveLength(5);
    expect(res.missing_files.every((f) => f.endsWith('.vue'))).toBe(true);
  });
});

describe('scan: output-folder names are ignored only at the root and at package roots', () => {
  let root: string;
  const put = (rel: string, content = 'export const x = 1;\n'): void => {
    const abs = join(root, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'vt-scan-dirs-'));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('scans src/coverage, src/build, src/out and src/dist; ignores the same names at the repo root', async () => {
    put('package.json', '{"name":"dirs-proj"}\n');
    put('src/core/index.js');
    put('src/coverage/report.js');
    put('src/build/steps.js');
    put('src/out/writer.js');
    put('src/dist/channels.js');
    put('src/widgets/Panel.svelte', '<script>let n = 0;</script>\n');
    // Real output at the repo root: never source.
    put('dist/bundle.js');
    put('build/app.js');
    put('coverage/lcov-report/prettify.js');
    put('out/server.js');

    const inv = await scan(root);
    expect(relList(root, inv.scanned_files)).toEqual([
      'src/build/steps.js',
      'src/core/index.js',
      'src/coverage/report.js',
      'src/dist/channels.js',
      'src/out/writer.js',
      'src/widgets/Panel.svelte',
    ]);
  });

  it('ignores output folders at a nested package root, and node_modules and dot-folders at any depth', async () => {
    put('package.json', '{"name":"mono","private":true}\n');
    put('packages/a/package.json', '{"name":"a"}\n');
    put('packages/a/src/index.js');
    put('packages/a/src/coverage/merge.js');
    put('packages/a/dist/index.js');
    put('packages/a/coverage/lcov-report/sorter.js');
    put('packages/a/src/node_modules/dep/index.js');
    put('packages/a/src/.cache/tmp.js');
    put('packages/a/src/.next/chunk.js');

    const inv = await scan(root);
    expect(relList(root, inv.scanned_files)).toEqual([
      'packages/a/src/coverage/merge.js',
      'packages/a/src/index.js',
    ]);
  });
});
