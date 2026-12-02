import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createReportObject } from '../../../src/reporter/report-object.js';
import { renderJson, serializeReport } from '../../../src/reporter/json-renderer.js';
import { checkDenominator } from '../../../src/coverage/denominator-check.js';

describe('json-renderer', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'vibe-test-json-'));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('writes current + history files with schema-valid audit payload', async () => {
    const r = createReportObject({ command: 'audit', repo_root: dir });
    r.classification = {
      app_type: 'spa',
      tier: 'internal',
      modifiers: [],
      confidence: 0.9,
    };
    r.findings.push({
      id: 'F1',
      severity: 'high',
      category: 'gap-smoke',
      title: 'Missing smoke test for App root',
    });
    const res = await renderJson({ report: r, repoRoot: dir });
    expect(res.validation.attempted).toBe(true);
    expect(res.validation.valid).toBe(true);
    expect(existsSync(res.currentPath)).toBe(true);
    expect(existsSync(res.historyPath)).toBe(true);

    const payload = JSON.parse(readFileSync(res.currentPath, 'utf8'));
    expect(payload.schema_version).toBe(1);
    expect(payload.command).toBe('audit');
    expect(payload.findings).toHaveLength(1);

    // History file should be named with sanitized timestamp.
    const histFiles = readdirSync(join(dir, '.vibe-test/state/history'));
    expect(histFiles.length).toBe(1);
    expect(histFiles[0]).toMatch(/^audit-/);
  });

  it('throws on schema violations (audit without required schema_version)', async () => {
    const r = createReportObject({ command: 'audit', repo_root: dir });
    // Pollute the report to force a schema violation. We bypass TypeScript to
    // simulate a malformed in-memory object.
    (r as unknown as { schema_version: unknown }).schema_version = 2;
    await expect(renderJson({ report: r, repoRoot: dir })).rejects.toThrow(/validation failed/);
  });

  it('supports skipValidation for commands without a schema mapping', async () => {
    const r = createReportObject({ command: 'posture', repo_root: dir });
    const res = await renderJson({ report: r, repoRoot: dir });
    // posture isn't in COMMAND_TO_SCHEMA — validation is skipped implicitly.
    expect(res.validation.attempted).toBe(false);
    expect(existsSync(res.currentPath)).toBe(true);
  });

  // Review PT-1: the coverage sidecar must carry the real denominator result.
  const SCORE_ABOVE_THRESHOLD = {
    current: 88,
    target: 70,
    per_level: { smoke: 88, behavioral: 88, edge: 0, integration: 0, performance: 0 },
  };

  it('coverage sidecar says denominator_honest:false and never passes for a cherry-picked run above threshold', async () => {
    const r = createReportObject({ command: 'coverage', repo_root: dir });
    r.score = SCORE_ABOVE_THRESHOLD;
    r.denominator = checkDenominator({
      reportedFiles: ['/p/src/a.ts'],
      actualSourceFiles: Array.from({ length: 40 }, (_, i) => `/p/src/f${i}.ts`).concat('/p/src/a.ts'),
    });
    expect(r.denominator.is_cherry_picked).toBe(true);

    const res = await renderJson({ report: r, repoRoot: dir });
    expect(res.validation.valid).toBe(true);
    const payload = JSON.parse(readFileSync(res.currentPath, 'utf8'));
    expect(payload.weighted_score).toBe(88);
    expect(payload.tier_threshold).toBe(70);
    expect(payload.denominator_honest).toBe(false);
    expect(payload.passes_tier_threshold).toBe(false);
  });

  it('coverage sidecar for an honest run is unchanged: denominator_honest:true and the score decides', async () => {
    const files = ['/p/src/a.ts', '/p/src/b.ts', '/p/src/c.ts', '/p/src/d.ts'];
    const honest = checkDenominator({ reportedFiles: files, actualSourceFiles: files });
    expect(honest.is_cherry_picked).toBe(false);

    const pass = createReportObject({ command: 'coverage', repo_root: dir });
    pass.score = SCORE_ABOVE_THRESHOLD;
    pass.denominator = honest;
    const passPayload = (await renderJson({ report: pass, repoRoot: dir })).payload;
    expect(passPayload.denominator_honest).toBe(true);
    expect(passPayload.passes_tier_threshold).toBe(true);

    const below = createReportObject({ command: 'coverage', repo_root: dir });
    below.score = { ...SCORE_ABOVE_THRESHOLD, current: 40 };
    below.denominator = honest;
    const belowPayload = (await renderJson({ report: below, repoRoot: dir })).payload;
    expect(belowPayload.denominator_honest).toBe(true);
    expect(belowPayload.passes_tier_threshold).toBe(false);
  });

  it('coverage sidecar does not claim honesty when no denominator result was attached', async () => {
    const r = createReportObject({ command: 'coverage', repo_root: dir });
    r.score = SCORE_ABOVE_THRESHOLD;
    const payload = (await renderJson({ report: r, repoRoot: dir })).payload;
    expect(payload.denominator_honest).toBe(false);
    expect(payload.passes_tier_threshold).toBe(false);
  });

  // Review PT-2: zero source files is indeterminate, never reported as honest.
  it('coverage sidecar does not claim honesty for an indeterminate denominator (zero source files)', async () => {
    const r = createReportObject({ command: 'coverage', repo_root: dir });
    r.score = SCORE_ABOVE_THRESHOLD;
    r.denominator = checkDenominator({ reportedFiles: [], actualSourceFiles: [] });
    expect(r.denominator.indeterminate).toBe(true);
    const payload = (await renderJson({ report: r, repoRoot: dir })).payload;
    expect(payload.denominator_honest).toBe(false);
    expect(payload.passes_tier_threshold).toBe(false);
  });

  it('serializeReport returns stable JSON text', () => {
    const r = createReportObject({ command: 'coverage', repo_root: '/x' });
    const out = serializeReport(r);
    expect(out).toMatch(/"schema_version": 1/);
  });
});
