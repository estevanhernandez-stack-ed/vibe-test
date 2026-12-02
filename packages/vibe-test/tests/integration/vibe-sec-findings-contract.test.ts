/**
 * Cross-plugin contract: vibe-sec writes `.vibe-sec/state/findings.jsonl`,
 * vibe-test reads it (review X1-2).
 *
 * `tests/fixtures/vibe-sec-findings/findings.jsonl` is real vibe-sec output,
 * copied byte for byte. It was produced by `generate.mjs` in the same folder,
 * which runs vibe-sec's own built engine (0.10.1 `dist/index.js`): its secret,
 * auth-model and supply-chain detectors over a four-file project, its own
 * detector-to-finding mappers, and its own `appendFindings` writer. No finding
 * in the sample was written by hand. Regenerate it with:
 *
 *   node tests/fixtures/vibe-sec-findings/generate.mjs <vibe-sec>/packages/vibe-sec/dist/index.js <empty dir>
 *
 * and copy `<empty dir>/.vibe-sec/state/findings.jsonl` over the fixture.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { validate, validateDetailed } from '../../src/state/schema-validators.js';

const SAMPLE = resolve(__dirname, '../fixtures/vibe-sec-findings/findings.jsonl');

function sampleLines(): Array<Record<string, unknown>> {
  return readFileSync(SAMPLE, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .map((l) => JSON.parse(l) as Record<string, unknown>);
}

describe('findings.schema.json describes what vibe-sec writes', () => {
  it('every line of real vibe-sec output validates', () => {
    const lines = sampleLines();
    expect(lines.length).toBe(4);
    for (const line of lines) {
      const res = validateDetailed('findings', line);
      expect(
        res.errors.map((e) => `${e.instancePath || '<root>'}: ${e.message ?? 'invalid'}`),
      ).toEqual([]);
      expect(res.valid).toBe(true);
    }
  });

  it('the sample carries the fields the SKILLs key on, under vibe-sec\'s names', () => {
    const lines = sampleLines();
    for (const line of lines) {
      expect(typeof line.id).toBe('string');
      expect(typeof line.created_at).toBe('string');
      expect(typeof line.primary_concern).toBe('string');
      expect(typeof line.finding_type).toBe('string');
      expect(['critical', 'high', 'medium', 'low']).toContain(line.severity_base);
      expect(['critical', 'high', 'medium', 'low']).toContain(line.severity_tier_adjusted);
      // `surface` is a plain string or null, never an object.
      expect(line.surface === null || typeof line.surface === 'string').toBe(true);
      // The names the old replicated schema required are not written by vibe-sec.
      for (const absent of ['finding_id', 'timestamp', 'severity', 'category']) {
        expect(line).not.toHaveProperty(absent);
      }
    }
    // Route findings carry the route path as written by the admin-route detector.
    const surfaces = lines.map((l) => l.surface);
    expect(surfaces).toContain('/api/admin/users');
    expect(surfaces).toContain(null);
  });

  it('allows fields a later vibe-sec may add', () => {
    const line = { ...sampleLines()[0], a_field_added_by_a_later_vibe_sec: { any: 'shape' } };
    expect(validate('findings', line)).toBe(true);
  });

  it('rejects a line missing a field vibe-sec always writes, so it can be reported as unreadable', () => {
    for (const required of [
      'schema_version',
      'id',
      'created_at',
      'primary_concern',
      'severity_base',
      'severity_tier_adjusted',
      'finding_type',
      'title',
    ]) {
      const line = { ...sampleLines()[1] };
      delete line[required];
      expect(validate('findings', line), `without ${required}`).toBe(false);
    }
  });

  it('rejects the shape the old replicated schema imagined', () => {
    const imagined = {
      schema_version: 1,
      timestamp: '2026-04-17T00:00:00.000Z',
      finding_id: 'sec-001',
      severity: 'high',
      category: 'missing-auth-check',
      surface: { kind: 'route', identifier: '/api/admin/users' },
    };
    expect(validate('findings', imagined)).toBe(false);
  });

  it('rejects an object-shaped surface on an otherwise real line', () => {
    const line = { ...sampleLines()[1], surface: { kind: 'route', identifier: '/api/admin/users' } };
    expect(validate('findings', line)).toBe(false);
  });
});
