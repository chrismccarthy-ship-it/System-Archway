import test from 'node:test';
import assert from 'node:assert/strict';
import { ScriptedModel, assistantMessage, functionCall, modelResponder } from '@openai/agents/testing';
import { draftAndCheck } from '../lib/agent.mjs';
import { draftOnce } from '../lib/generate.mjs';
import { GOOD, BAD, envelope } from './fixtures.mjs';

const clone = (x) => JSON.parse(JSON.stringify(x));
const call = (architecture, id) => [functionCall('run_analysis', { architecture }, { callId: id })];
const answer = (architecture, extra) => [assistantMessage(JSON.stringify(envelope(architecture, extra)))];

test('agent loop: bad draft, engine findings, repaired draft, verified by the server', async () => {
  const events = [];
  const model = new ScriptedModel([call(BAD, 'c1'), call(GOOD, 'c2'), answer(GOOD)]);
  const r = await draftAndCheck('connect Salesforce to FIS with an AI agent', { model, emit: (e) => events.push(e) });
  assert.equal(r.ok, true);
  assert.equal(r.analysisCalls, 2);
  assert.equal(events.length, 2);
  assert.ok(r.rounds[0].high >= 2 && r.rounds[0].titles.some((t) => t.includes('AI direct access to core system')));
  assert.equal(r.rounds[1].high, 0);
  assert.equal(r.verdict.pass, true, JSON.stringify(r.verdict));
  assert.equal(r.archway.nodes.length, 9);
});

test('agent loop: the model is told exactly why an invalid draft was rejected', async () => {
  const broken = clone(GOOD); broken.edges[0].target = 'ghost';
  let toolOutput = null;
  const model = new ScriptedModel([
    call(broken, 'c1'),
    modelResponder((recorded) => { toolOutput = JSON.stringify(recorded.request.input); return call(GOOD, 'c2'); }),
    answer(GOOD),
  ]);
  const r = await draftAndCheck('x', { model });
  assert.equal(r.rounds[0].valid, false);
  assert.match(toolOutput, /not a node id/);
  assert.equal(r.verdict.pass, true);
});

test('agent loop: a model that claims success without fixing anything does not pass', async () => {
  const model = new ScriptedModel([call(BAD, 'c1'), answer(BAD)]);
  const r = await draftAndCheck('x', { model });
  assert.equal(r.ok, true);
  assert.equal(r.verdict.pass, false);
  assert.ok(r.verdict.reasons.some((x) => x.includes('AI direct access to core system')));
});

test('agent loop: clearing a finding by switching the PII flag off is caught', async () => {
  const flipped = clone(GOOD);
  // Remove the gateway and call the model directly, with the PII flag conveniently off.
  flipped.nodes = flipped.nodes.filter((n) => n.id !== 'gateway');
  flipped.edges = flipped.edges.filter((e) => e.source !== 'gateway' && e.target !== 'gateway');
  const direct = clone(GOOD.edges[3]); direct.target = 'llm';
  const first = clone(flipped); first.edges.push({ ...direct, pii: true });
  const final = clone(flipped); final.edges.push({ ...direct, pii: false });
  const model = new ScriptedModel([call(first, 'c1'), call(final, 'c2'), answer(final)]);
  const r = await draftAndCheck('x', { model });
  assert.equal(r.rounds[1].high, 0, 'the rule engine alone is satisfied');
  assert.equal(r.verdict.pass, false, 'the server is not');
  assert.ok(r.structural.some((s) => s.id === 'pii_flag_dropped'));
});

test('agent loop: hitting the turn cap returns the best checked draft with a note', async () => {
  const model = new ScriptedModel([call(BAD, 'c1'), call(GOOD, 'c2'), call(BAD, 'c3'), call(BAD, 'c4')]);
  const r = await draftAndCheck('x', { model, maxTurns: 3 });
  assert.equal(r.ok, true);
  assert.match(r.notes.join(' '), /used all 3 turns/);
  assert.equal(r.verdict.pass, true); // the best checked draft was the governed one
});

test('agent loop: answering without calling the engine is noted, and still checked', async () => {
  const r = await draftAndCheck('x', { model: new ScriptedModel([answer(BAD)]) });
  assert.equal(r.analysisCalls, 0);
  assert.match(r.notes.join(' '), /without calling the rule engine/);
  assert.equal(r.verdict.pass, false);
});

// One-shot path with a stand-in for the OpenAI client.
const fakeClient = (...envelopes) => {
  const calls = [];
  return { calls, responses: { parse: async (body) => { calls.push(body); return { status: 'completed', output: [], output_parsed: envelopes[Math.min(calls.length - 1, envelopes.length - 1)], usage: { total_tokens: 1 } }; } } };
};

test('one-shot draft: request shape, validation and analysis', async () => {
  const client = fakeClient(envelope(GOOD, { assumptions: ['Assumed online banking is the channel.'] }));
  const r = await draftOnce('connect Salesforce to FIS with an AI agent', { client, model: 'test-model', retries: 0 });
  assert.equal(client.calls.length, 1);
  assert.equal(client.calls[0].text.format.type, 'json_schema');
  assert.equal(client.calls[0].store, false);
  assert.equal(r.verdict.pass, true);
  assert.equal(r.assumptions.length, 1);
});

test('one-shot draft: an invalid draft is sent back once with its errors', async () => {
  const broken = clone(GOOD); broken.edges[0].target = 'ghost';
  const client = fakeClient(envelope(broken), envelope(GOOD));
  const r = await draftOnce('x', { client, model: 'test-model', retries: 1 });
  assert.equal(client.calls.length, 2);
  assert.match(client.calls[1].input, /not a node id/);
  assert.equal(r.ok, true);
  const strict = await draftOnce('x', { client: fakeClient(envelope(broken)), model: 'test-model', retries: 0 });
  assert.equal(strict.ok, false);
  assert.equal(strict.verdict.pass, false);
});

test('one-shot draft: refusals and truncated output become readable errors', async () => {
  const incomplete = { responses: { parse: async () => ({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [] }) } };
  await assert.rejects(draftOnce('x', { client: incomplete, model: 'm' }), /stopped early \(max_output_tokens\)/);
  const refused = { responses: { parse: async () => ({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }], output_parsed: null }) } };
  await assert.rejects(draftOnce('x', { client: refused, model: 'm' }), /declined the request/);
});
