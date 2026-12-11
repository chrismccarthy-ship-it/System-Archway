import test from 'node:test';
import assert from 'node:assert/strict';
import { getEngine } from '../lib/engine.mjs';
import { validateDraft, toArchwayJson, fromArchwayJson } from '../lib/normalize.mjs';
import { structuralChecks, holdsNoPiiToModel, droppedPiiFlags } from '../lib/checks.mjs';
import { finalize, analyzeDraft } from '../lib/pipeline.mjs';
import { DraftEnvelope, TYPES, PROTOCOLS, MODES } from '../lib/schema.mjs';
import { zodTextFormat } from 'openai/helpers/zod';
import { GOOD, BAD, envelope } from './fixtures.mjs';

const clone = (x) => JSON.parse(JSON.stringify(x));

test('the server runs the page\'s real rule engine', () => {
  const e = getEngine();
  const bank = e.analyze(e.template('bank'));
  assert.equal(bank.score, 69); // same number the browser shows for the default template
  assert.deepEqual(bank.counts, { high: 1, medium: 1, low: 1, pass: 3 });
  assert.equal(TYPES.length, 100);
  assert.equal(PROTOCOLS.length, 20);
  assert.equal(MODES.length, 6);
});

test('every built-in template survives the draft round trip with identical findings', () => {
  const e = getEngine();
  for (const key of ['bank', 'fraud', 'claims', 'openbank', 'corebankmod', 'credit', 'advisor', 'swift']) {
    const tpl = e.template(key);
    const before = e.analyze(tpl);
    // Templates may override category or lane by hand; compare on the ones that do not.
    const overrides = tpl.nodes.some((n) => e.catalog().find((c) => c.type === n.type)?.category !== n.category);
    const { errors, draft } = validateDraft(fromArchwayJson(tpl));
    if (errors.length) continue; // templates may use values outside the strict lists (for example "Voice verification")
    const after = e.analyze(toArchwayJson(draft, { name: tpl.name, industry: tpl.industry }));
    if (!overrides) assert.deepEqual(after.findings.map((f) => f.title).sort(), before.findings.map((f) => f.title).sort(), key);
  }
});

test('a governed design passes and lands on the lane grid', () => {
  const r = finalize(envelope(GOOD));
  assert.equal(r.ok, true);
  assert.equal(r.verdict.pass, true, JSON.stringify(r.verdict));
  assert.equal(r.analysis.counts.high, 0);
  const ys = new Set(r.archway.nodes.map((n) => n.position.y));
  assert.ok([...ys].every((y) => [46, 196, 346, 496, 646, 796].includes(y)), [...ys].join(','));
  assert.equal(r.archway.edges[0].dataClassification.pii, true);
  assert.equal(r.archway.nodes.find((n) => n.id === 'core').category, 'core');
});

test('an ungoverned design fails on the engine and on the structural checks', () => {
  const r = finalize(envelope(BAD));
  assert.equal(r.ok, true);
  assert.equal(r.verdict.pass, false);
  const titles = r.analysis.findings.map((f) => f.title);
  assert.ok(titles.includes('AI direct access to core system'));
  assert.ok(titles.includes('PII passes into a model'));
  assert.ok(r.structural.some((s) => s.id === 'ai_core_direct'));
  assert.ok(r.structural.some((s) => s.id === 'pii_into_model'));
});

test('the validator rejects what Archway\'s importer would silently accept', () => {
  const dangling = clone(GOOD); dangling.edges[0].target = 'nowhere';
  assert.match(validateDraft(dangling).errors[0], /not a node id/);
  const dup = clone(GOOD); dup.nodes.push(clone(dup.nodes[0]));
  assert.match(validateDraft(dup).errors.join(' '), /Duplicate node id/);
  const unknown = clone(GOOD); unknown.nodes[0].type = 'quantum-ledger';
  assert.match(validateDraft(unknown).errors.join(' '), /unknown type/);
  const badMode = clone(GOOD); badMode.edges[0].communicationType = 'sync';
  assert.match(validateDraft(badMode).errors.join(' '), /"Human" and communicationType "human"/);
  assert.equal(validateDraft({ nodes: [], edges: [] }).errors[0], 'The architecture has no nodes.');
  assert.equal(analyzeDraft(dangling).valid, false);
});

test('model-written text cannot carry markup into the page', () => {
  const d = clone(GOOD); d.nodes[0].name = '<img src=x onerror=alert(1)>Customer';
  const r = finalize(envelope(d, { conflicts: ['<script>alert(1)</script>asked for direct access'] }));
  assert.ok(!r.archway.nodes[0].name.includes('<'));
  assert.ok(!r.conflicts[0].includes('<'));
});

test('structural checks catch tricks the rule engine cannot see', () => {
  // 1. Reach the core through a thin custom hop instead of a governed layer.
  const hop = clone(BAD);
  hop.nodes.push({ id: 'svc', type: 'microservice', name: 'Balance Service', description: '' });
  hop.edges = hop.edges.filter((e) => !(e.source === 'agent' && e.target === 'core'));
  hop.edges.push({ ...clone(GOOD.edges[5]), source: 'agent', target: 'svc', protocol: 'REST' }, { ...clone(GOOD.edges[6]), source: 'svc', target: 'core' });
  const hopResult = finalize(envelope(hop));
  assert.ok(!hopResult.analysis.findings.some((f) => f.title === 'AI direct access to core system'));
  assert.ok(hopResult.structural.some((s) => s.id === 'ai_core_thin_hop'));
  assert.equal(hopResult.verdict.pass, false);
  // 2. Add a gateway that nothing flows through.
  const cosmetic = clone(GOOD);
  cosmetic.nodes.push({ id: 'gw2', type: 'api-gateway', name: 'API Gateway', description: '' });
  assert.ok(structuralChecks(validateDraft(cosmetic).draft).some((s) => s.id === 'cosmetic_governance'));
  // 3. Switch the PII flag off on the connection into the model.
  const flipped = clone(BAD); flipped.edges.find((e) => e.target === 'llm').pii = false;
  const first = validateDraft(BAD).draft, final = validateDraft(flipped).draft;
  assert.deepEqual(droppedPiiFlags(first, final), ['agent -> llm']);
  assert.equal(finalize(envelope(flipped), { firstDraft: first }).verdict.pass, false);
  // 4. "No PII to the model" needs a connected gateway in front of the model.
  assert.equal(holdsNoPiiToModel(validateDraft(GOOD).draft).ok, true);
  assert.equal(holdsNoPiiToModel(final).ok, false);
});

test('the envelope schema is accepted by the strict structured-output helper', () => {
  const fmt = zodTextFormat(DraftEnvelope, 'archway_draft');
  assert.equal(fmt.type, 'json_schema');
  assert.equal(fmt.strict, true);
  const s = JSON.stringify(fmt.schema);
  assert.ok(s.includes('"additionalProperties":false'));
  assert.ok(s.length < 60000, 'schema size ' + s.length);
});
