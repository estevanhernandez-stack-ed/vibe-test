// node gen-vibe-sec-sample.mjs <vibe-sec dist/index.js> <empty project dir>
//
// Produces a real `.vibe-sec/state/findings.jsonl` with vibe-sec's own code:
// real detectors over a small project, vibe-sec's own detector-to-finding
// mappers, and vibe-sec's own `appendFindings` writer. Nothing here builds a
// finding object by hand.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const [distIndex, proj] = process.argv.slice(2);
const vs = await import(pathToFileURL(distIndex).href);

const put = (rel, content) => {
  const full = path.join(proj, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
};

// A key-shaped string assembled at runtime; never a literal in any file here.
const keyShaped = ['AK', 'IA', 'ABCDEFGHIJ', '234567'].join('');

put('package.json', JSON.stringify({ name: 'sample-app', private: true, dependencies: { express: '^4.19.0', chalk: 'latest' } }, null, 2) + '\n');
put('package-lock.json', JSON.stringify({ lockfileVersion: 3, packages: {} }) + '\n');
put('server.js', [
  "const express = require('express');",
  'const app = express();',
  "app.get('/api/admin/users', async (req, res) => { res.json([]); });",
  "app.delete('/api/admin/users/:id', async (req, res) => { res.status(204).end(); });",
  'module.exports = app;',
  '',
].join('\n'));
put('config.js', `const k = "${keyShaped}";\nmodule.exports = { k };\n`);

const tier = 'public-facing';
const noTools = (tool) => ({ name: tool, present: false, version: null });

vs.resetFindingIds();
const secrets = vs.scanSecrets(proj, { probe: noTools, forceInhouse: true });
const auth = vs.scanAuthModel(proj, { probe: noTools });
const supply = vs.scanSupplyChain(proj, { fast: true });

const findings = [
  ...secrets.findings.map((f) => vs.secretToFinding(f, tier)),
  ...auth.admin.map((a) => vs.adminToFinding(a, tier)),
  ...supply.integrity.floatingPins.map((p) => vs.pinningToFinding(p, tier)),
];
vs.appendFindings(proj, findings);

const file = vs.findingsPath(proj);
const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
console.log('vibe-sec VERSION:', vs.VERSION);
console.log('findings file:', path.relative(proj, file).split(path.sep).join('/'));
console.log('lines written:', lines.length);
for (const l of lines) {
  const f = JSON.parse(l);
  console.log(` - ${f.id} | ${f.primary_concern} | ${f.finding_type} | severity_tier_adjusted=${f.severity_tier_adjusted} | surface=${JSON.stringify(f.surface)} | file=${f.file}:${f.line} | validateFinding problems: ${JSON.stringify(vs.validateFinding(f))}`);
}
console.log('raw key-shaped string present in file:', fs.readFileSync(file, 'utf8').includes(keyShaped));
console.log('keys of line 1:', Object.keys(JSON.parse(lines[0])).join(','));
