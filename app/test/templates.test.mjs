// The template libraries: every template must be a valid draft, carry no must-not finding its
// source file does not accept, and match what was generated into public/archway-templates.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildAll, ALL } from '../templates/build.mjs';
import * as salesforce from '../templates/salesforce.mjs';
import * as cross from '../templates/cross-industry.mjs';

const built = buildAll();

test('seventeen Salesforce and eight cross-industry templates, all with unique keys', () => {
  assert.equal(salesforce.TEMPLATES.length, 17);
  assert.equal(cross.TEMPLATES.length, 8);
  assert.equal(new Set(ALL.map((t) => t.key)).size, 25);
});

test('every template is valid and carries no finding it has not accepted', () => {
  for (const b of built) {
    assert.equal(b.result.ok, true, `${b.key}: ${b.result.errors?.join('; ')}`);
    assert.deepEqual(b.blocking, [], `${b.key}: ${b.blocking.join('; ')}`);
  }
});

test('the only HIGH finding any template carries is the accepted agent-to-Data-360 read', () => {
  let withHigh = 0;
  for (const b of built) {
    const highs = b.result.analysis.findings.filter((f) => f.severity === 'high');
    if (highs.length) withHigh++;
    for (const f of highs) {
      assert.ok(b.key.startsWith('sf_'), `${b.key} is not a Salesforce template but has a HIGH finding`);
      assert.equal(f.title, 'AI direct database access', `${b.key}: unexpected HIGH finding ${f.title}`);
      assert.ok(f.nodeNames.includes('Data 360'), `${b.key}: the flagged read is not Data 360`);
    }
  }
  assert.equal(withHigh, 14);
});

test('every model call goes through a gateway with personal data masked', () => {
  for (const b of built) {
    const d = b.result.draft;
    const models = new Set(d.nodes.filter((n) => n.type === 'llm').map((n) => n.id));
    for (const e of d.edges) if (models.has(e.target)) {
      assert.equal(e.pii, false, `${b.key}: personal data reaches the model`);
      assert.equal(d.nodes.find((n) => n.id === e.source).type, 'llm-gateway', `${b.key}: model called without a gateway`);
    }
  }
});

test('the generated browser file is up to date with the source', () => {
  const js = fs.readFileSync(new URL('../public/archway-templates.js', import.meta.url), 'utf8');
  const data = JSON.parse(/var DATA = (\{.*\});\n/.exec(js)[1]);
  assert.deepEqual(data.templates.map((t) => t.key), built.map((b) => b.key), 'run "npm run templates"');
  assert.deepEqual(data.templates.map((t) => t.archway), built.map((b) => b.result.archway));
});
