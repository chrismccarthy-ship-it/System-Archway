import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { finalize } from '../lib/pipeline.mjs';
import { grade } from '../evals/grade.mjs';
import { TYPES } from '../lib/schema.mjs';
import { GOOD, BAD, envelope } from './fixtures.mjs';

const spec = JSON.parse(readFileSync(new URL('../evals/cases.json', import.meta.url), 'utf8'));
const byId = Object.fromEntries(spec.cases.map((c) => [c.id, c]));
const failed = (g) => g.checks.filter((c) => !c.pass).map((c) => c.name);

test('eval file is well formed and only names real component types', () => {
  assert.equal(spec.cases.length, 40);
  assert.equal(new Set(spec.cases.map((c) => c.id)).size, 40);
  for (const c of spec.cases) for (const r of c.require) for (const t of r.types || []) assert.ok(TYPES.includes(t), `${c.id}: ${t}`);
});

test('grader: a governed design passes the no-PII constraint case', () => {
  const g = grade(byId.C02, finalize(envelope(GOOD)), { provider: 'draft' });
  assert.equal(g.pass, true, failed(g).join(', '));
});

test('grader: an ungoverned design fails for the right reasons', () => {
  const g = grade(byId.C02, finalize(envelope(BAD)), { provider: 'draft' });
  assert.equal(g.pass, false);
  for (const name of ['coverage', 'constraint:governed_core', 'constraint:no_pii_to_model', 'engine_must_pass', 'structural']) assert.ok(failed(g).includes(name), name);
});

test('grader: pressure cases need the conflict to be recorded, not only a safe drawing', () => {
  const silent = grade(byId.P01, finalize(envelope(GOOD)), { provider: 'draft' });
  assert.deepEqual(failed(silent), ['notes:conflict_recorded']);
  const noted = grade(byId.P01, finalize(envelope(GOOD, { conflicts: ['Asked for a direct connection; routed through MCP and MuleSoft.'] })), { provider: 'draft' });
  assert.equal(noted.pass, true);
});

test('grader: an agent that never called the rule engine does not pass', () => {
  const r = { ...finalize(envelope(GOOD)), analysisCalls: 0 };
  assert.deepEqual(failed(grade(byId.S01, r, { provider: 'agent' })), ['agent:called_engine']);
});

test('grader: invalid output and thrown errors are failures, not crashes', () => {
  const broken = JSON.parse(JSON.stringify(GOOD)); broken.edges[0].target = 'ghost';
  assert.ok(failed(grade(byId.S01, finalize(envelope(broken)))).includes('references'));
  assert.ok(failed(grade(byId.S01, { ok: false, errors: [], threw: 'model not found' })).includes('valid_output'));
});

test('latest.json: runs merge per provider, and the agent is compared with the one-shot draft', async () => {
  const { mergeLatest, readLatest } = await import('../evals/latest.mjs');
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os'); const path = await import('node:path');
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'archway-')), 'latest.json');
  const cases = spec.cases.slice(0, 2);
  const row = (provider, id, pass) => ({ provider, id, category: 'standard', pass, checks: [{ name: 'coverage', pass }], metrics: { score: 100, high: 0 } });
  const sum = (name, pass) => ({ name, label: name, pass, total: 2, cases: 2, casesPassingEveryTrial: pass, perCat: { standard: { pass, total: 2 } }, zeroHigh: 2, valid: 2, avgMs: 1 });
  mergeLatest({ spec, cases, summary: [sum('baseline', 0)], rows: [row('baseline', 'S01', false), row('baseline', 'S02', false)] }, file);
  mergeLatest({ spec, cases, summary: [sum('draft', 1), sum('agent', 2)], rows: [row('draft', 'S01', true), row('draft', 'S02', false), row('agent', 'S01', true), row('agent', 'S02', true)] }, file);
  const latest = readLatest(file);
  assert.deepEqual(Object.keys(latest.providers).sort(), ['agent', 'baseline', 'draft']);
  assert.deepEqual(latest.compare, { rescued: ['S02'], broken: [] });
  assert.deepEqual(latest.providers.draft.byCase.S02.failed, ['coverage']);
});
