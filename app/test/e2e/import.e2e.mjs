// End-to-end check of the import experience in a real browser, against the real page and the
// real endpoint code. Only the model provider is a fake, so no key and no network are needed.
//
//   npm run test:e2e          (needs Google Chrome; set CHROME_PATH to use another Chromium)
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, '..', '..');
const FIX = path.join(HERE, '..', 'fixtures', 'import');
process.env.APP_PASSCODE = 'e2e-passcode';
delete process.env.ARCHWAY_IMPORT_ALLOW_OPEN;
process.env.OPENAI_API_KEY = 'e2e-placeholder-not-a-key'; // the health check wants a key to exist; the provider below is a fake

const { createHandler } = await import('../../api/import/extract.mjs');
const { default: health } = await import('../../api/health.mjs');
const { readPdf } = await import('../../lib/import/pdf.mjs');

const UNK = { protocol: 'unknown', protocol_evidence: '', communication_type: 'unknown', communication_type_evidence: '', authentication: 'unknown', authentication_evidence: '',
  encryption: 'unknown', encryption_evidence: '', pii: 'unknown', pii_evidence: '', financial: 'unknown', financial_evidence: '' };
const zero = { x: 0, y: 0, width: 0, height: 0 };
const seen = [];
const provider = {
  name: 'openai', configured: () => true, defaultModel: () => 'e2e-fake-model',
  async extract(args) {
    seen.push(args);
    const pdf = args.parts.some((p) => p.kind === 'text' && p.text.includes('<document_text'));
    return { model: 'e2e-fake-model', usage: null, data: {
      nodes: [
        { id: 'mobile', label: 'Mobile App', type: 'mobile', description: '', source_id: 'src1', region: zero },
        { id: 'gateway', label: 'API Gateway', type: 'api-gateway', description: '', source_id: 'src1', region: zero },
        { id: 'core', label: 'Core Banking', type: 'core-banking', description: '', source_id: 'src1', region: zero },
      ],
      edges: [
        { source: 'mobile', target: 'gateway', label: pdf ? '' : 'REST', source_id: 'src1', ...UNK, protocol: 'REST', protocol_evidence: pdf ? 'over REST with OAuth 2.0' : 'REST',
          ...(pdf ? { authentication: 'OAuth 2.0', authentication_evidence: 'REST with OAuth 2.0' } : { authentication: 'OAuth 2.0', encryption: 'TLS 1.3', pii: 'no' }) },
        { source: 'gateway', target: 'core', label: '', source_id: 'src1', ...UNK },
      ],
      assumptions: [], warnings: [], unresolved_questions: ['How does the gateway authenticate to the core?'],
    } };
  },
};
const extract = createHandler({ provider, readPdf });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json' };
const PUBLIC = path.join(APP, 'public');
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/health') return health(req, res);
  if (url.pathname === '/api/import/extract') return extract(req, res);
  if (url.pathname.startsWith('/api/')) { res.statusCode = 404; return res.end('{}'); }
  const file = path.join(PUBLIC, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)));
  if (!file.startsWith(PUBLIC + path.sep) || !existsSync(file) || !statSync(file).isFile()) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chrome', args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
const page = await context.newPage();
const pageErrors = [];
const outbound = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) outbound.push(r.url()); });
page.on('dialog', (d) => d.accept('e2e-passcode'));

const results = [];
const step = async (name, fn) => { await fn(); results.push(name); console.log('ok  ' + name); };
const exportJson = () => page.evaluate(() => window.serialize());
const openImport = async () => { await page.click('#btn-import'); await page.waitForSelector('#importdmodal.open'); };
const upload = (file) => page.setInputFiles('#impfile', path.join(FIX, file));

try {
  await page.goto(base + '/');
  await page.waitForFunction(() => window.ArchwayImport && document.querySelectorAll('g.node').length > 0);
  const original = await exportJson();
  const originalCount = JSON.parse(original).nodes.length;

  await step('the page shows who an image will be sent to before anything is sent', async () => {
    await openImport();
    await upload('diagram.png');
    await page.waitForSelector('#imp-send');
    const text = await page.textContent('#imp-ai');
    assert.match(text, /through the Archway server to OpenAI/);
    assert.equal(seen.length, 0, 'choosing a file sends nothing');
    assert.equal(await page.locator('#ai-key').count(), 0, 'there is no API key field');
    assert.ok(await page.evaluate(() => Boolean(state.underlay && state.underlay.src.startsWith('data:image/png'))), 'the tracing underlay is in place');
  });

  await step('extraction returns a proposal for review and leaves the canvas alone', async () => {
    await page.click('#imp-send');
    await page.waitForSelector('#imp-accept');
    assert.equal(seen.length, 1);
    assert.equal(await exportJson(), original, 'the architecture is unchanged while a proposal is open');
    const review = await page.textContent('#imp-review');
    if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(process.env.E2E_SHOTS, 'review.png') });
    assert.match(review, /UNCONFIRMED/);
    assert.match(review, /Mobile App/);
    assert.match(review, /How does the gateway authenticate to the core\?/);
    assert.match(review, /without pointing at evidence/, 'the fabricated OAuth 2.0 / TLS 1.3 / "no PII" were reset and reported');
    assert.ok(!/OAuth 2\.0<\/|TLS 1\.3<\//.test(await page.innerHTML('#imp-review table:nth-of-type(1)')));
  });

  await step('rejecting changes nothing', async () => {
    await page.click('#imp-reject');
    assert.equal(await exportJson(), original);
    assert.equal(await page.locator('#imp-accept').count(), 0);
    assert.match(await page.textContent('#imp-status'), /not changed/);
  });

  await step('a proposal goes stale when the canvas changes, and is refused', async () => {
    await page.click('#imp-send');
    await page.waitForSelector('#imp-accept');
    await page.evaluate(() => { state.nodes[0].name = 'Renamed while a proposal was open'; });
    const edited = await exportJson();
    await page.click('#imp-accept');
    assert.match(await page.textContent('#imp-decision'), /architecture changed after this proposal was made/);
    assert.equal(await exportJson(), edited, 'the edited architecture is still there');
    await page.click('#imp-reject');
  });

  let imported;
  await step('accepting replaces the canvas with unconfirmed items and explicit unknowns', async () => {
    await page.click('#imp-send');
    await page.waitForSelector('#imp-accept');
    await page.click('#imp-accept');
    await page.waitForFunction(() => state.nodes.length === 3);
    imported = JSON.parse(await exportJson());
    assert.equal(imported.edges.length, 2);
    const [labelled, bare] = imported.edges;
    assert.equal(labelled.protocol, 'REST');
    assert.deepEqual([labelled.authentication, labelled.encryption, labelled.dataClassification.pii], [null, null, null]);
    assert.deepEqual([bare.protocol, bare.authentication, bare.encryption, bare.communicationType, bare.payload], [null, null, null, null, null]);
    assert.deepEqual(bare.dataClassification, { pii: null, financial: null });
    assert.ok(!/OAuth|TLS 1\.|"JSON"|MFA/.test(JSON.stringify(imported.edges)), 'no fabricated security or payload defaults');
    assert.equal(imported.provenance.proposal.extraction.provider, 'openai');
    assert.ok(imported.provenance.accepted.at);
    assert.ok(Object.values(imported.provenance.edges).every((e) => e.confirmed === false));
    assert.equal(await page.locator('g.node.imp-unconfirmed').count(), 3);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(process.env.E2E_SHOTS, 'accepted.png') });
    assert.match(await page.textContent('#imp-gaps'), /unknown/);
    assert.ok(await page.evaluate(() => Boolean(state.underlay)), 'the underlay stays for side-by-side checking');
    const state0 = await page.evaluate(() => ({ auth: state.edges[1].auth, pii: state.edges[1].pii, proto: state.edges[1].protocol }));
    assert.deepEqual(state0, { auth: 'Unknown', pii: null, proto: 'Unknown' }, 'the canvas shows Unknown, not a default');
  });

  await step('the inspector shows Unknown, and a value a person sets is recorded as theirs', async () => {
    await page.evaluate(() => { window.select('edge', state.edges[1].id); });
    await page.waitForSelector('.imp-banner');
    if (process.env.E2E_SHOTS) await page.screenshot({ path: path.join(process.env.E2E_SHOTS, 'inspector.png') });
    assert.match(await page.textContent('.imp-banner'), /Unknown is not “None” and not “No”/);
    assert.equal(await page.evaluate(() => document.getElementById('ei-auth').value), '__unknown__');
    assert.equal(await page.evaluate(() => document.getElementById('ei-enc').selectedOptions[0].textContent), 'Unknown');
    await page.selectOption('#ei-auth', 'mTLS');
    const after = JSON.parse(await exportJson());
    assert.equal(after.edges[1].authentication, 'mTLS');
    assert.equal(after.edges[1].encryption, null, 'the other properties are still unknown');
    assert.deepEqual(after.provenance.edges[after.edges[1].id].properties.authentication, { status: 'stated', evidence: [], verification: 'human-confirmed' });
    await page.evaluate(() => { const e = state.edges[1]; e.auth = 'Unknown'; e.unk.push('authentication'); }); // put it back for the next steps
  });

  await step('export then import is lossless, twice over', async () => {
    const first = await exportJson();
    await page.evaluate((t) => window.deserialize(t), first);
    const second = await exportJson();
    await page.evaluate((t) => window.deserialize(t), second);
    const third = await exportJson();
    assert.equal(second, first);
    assert.equal(third, first);
    assert.equal(JSON.parse(third).edges[1].authentication, null);
  });

  await step('a native JSON file with nulls and missing fields keeps them unknown', async () => {
    const text = readFileSync(path.join(FIX, 'archway-with-unknowns.json'), 'utf8');
    await page.evaluate((t) => window.deserialize(t), text);
    const out = JSON.parse(await exportJson());
    const src = JSON.parse(text);
    const e1 = out.edges.find((e) => e.id === 'e1'), e2 = out.edges.find((e) => e.id === 'e2'), e3 = out.edges.find((e) => e.id === 'e3');
    assert.deepEqual([e1.authentication, e1.encryption, e1.dataClassification.pii, e1.dataClassification.financial], [null, null, null, true]);
    assert.deepEqual([e2.protocol, e2.authentication, e2.encryption, e2.dataClassification.pii], [null, null, null, null], 'missing fields did not become OAuth 2.0 / TLS 1.3 / REST');
    assert.deepEqual([e3.authentication, e3.encryption, e3.dataClassification.pii], ['None', 'None', false], '"None" and false are kept as stated');
    assert.equal(out.nodes.find((n) => n.id === 'n3').type, null);
    assert.deepEqual(out.provenance, src.provenance, 'existing evidence is carried through');
  });

  await step('undo puts the previous architecture back', async () => {
    // Re-import so there is an accepted import to undo.
    const before = await exportJson();
    await openImport();
    await upload('diagram.jpg');
    await page.waitForSelector('#imp-send');
    await page.click('#imp-send');
    await page.waitForSelector('#imp-accept');
    await page.click('#imp-accept');
    await page.waitForFunction(() => state.nodes.length === 3 && state.nodes[0].name === 'Mobile App');
    await page.evaluate(() => window.ArchwayImport.undo());
    assert.equal(await exportJson(), before);
  });

  await step('Mermaid and Draw.io are parsed in the browser and reviewed as proposals, with no defaults', async () => {
    for (const [file, format] of [['diagram.mmd', 'mermaid'], ['diagram.drawio', 'drawio']]) {
      const before = await exportJson();
      const calls = seen.length;
      await openImport();
      await upload(file);
      await page.waitForSelector('#imp-accept');
      assert.equal(seen.length, calls, `${format}: no model call`);
      assert.equal(await exportJson(), before, `${format}: nothing applied before review`);
      const p = await page.evaluate(() => window.ArchwayImport.proposal);
      assert.deepEqual([p.extraction.method, p.extraction.provider], [format, 'none']);
      assert.deepEqual(p.nodes.map((n) => n.name).sort(), ['API Gateway', 'Core Banking', 'Mobile App'], `${format}: parser output`);
      assert.equal(p.edges.length, 2);
      assert.equal(p.edges.find((e) => e.label === 'REST').properties.protocol.value, null, 'a label is kept as a label; the protocol field is not assumed from it');
      await page.click('#imp-accept');
      await page.waitForFunction(() => state.nodes.length === 3 && state.edges.every((e) => e.auth === 'Unknown'));
      const out = JSON.parse(await exportJson());
      assert.ok(!/OAuth|TLS 1\.|MFA/.test(JSON.stringify(out.edges)), `${format}: no fabricated security defaults`);
      assert.ok(out.edges.every((e) => e.authentication === null && e.dataClassification.pii === null));
    }
  });

  await step('a PDF page becomes the underlay and is read from its text and its picture', async () => {
    const calls = seen.length;
    await openImport();
    await upload('architecture.pdf');
    await page.waitForFunction(() => /page 1 of this PDF/.test(document.getElementById('imp-ai').textContent), null, { timeout: 20000 });
    assert.ok(await page.evaluate(() => state.underlay.src.startsWith('data:image/jpeg')), 'the rendered page is the underlay');
    assert.match(await page.textContent('#imp-ai'), /page 1 of this PDF/);
    assert.equal(await page.locator('#imp-page').count(), 1, 'a two-page PDF offers a page picker');
    await page.click('#imp-send');
    await page.waitForSelector('#imp-accept');
    assert.equal(seen.length, calls + 1);
    const sent = seen.at(-1).parts;
    assert.ok(sent.some((x) => x.kind === 'text' && x.text.includes('Mobile App calls API Gateway over REST with OAuth 2.0')), 'native PDF text was sent');
    assert.equal(sent.filter((x) => x.kind === 'image').length, 1, 'with the page picture');
    const p = await page.evaluate(() => window.ArchwayImport.proposal);
    assert.equal(p.extraction.method, 'pdf-text+vision');
    assert.deepEqual([p.sources[0].page, p.sources[0].pages], [1, 2]);
    const props = p.edges[0].properties;
    assert.deepEqual([props.authentication.value, props.authentication.verification], ['OAuth 2.0', 'source-text-match'], 'stated in the document text, so it is kept, with its evidence');
    assert.equal(p.edges[1].properties.authentication.value, null);
    await page.click('#imp-reject');
  });

  await step('the browser never talks to a model provider and holds no credential', async () => {
    // The page loads its fonts from Google Fonts (as it did before this change). Nothing else leaves.
    const other = outbound.filter((u) => !/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u));
    assert.deepEqual(other, [], 'every other request went to the Archway server');
    assert.ok(outbound.every((u) => !/anthropic|openai/i.test(u)));
    const html = await page.content();
    assert.ok(!/api\.anthropic\.com|api\.openai\.com|sk-ant-|x-api-key/i.test(html));
    assert.ok(seen.every((c) => c.tools === undefined));
  });

  assert.deepEqual(pageErrors, [], 'no script errors in the page');
  assert.ok(originalCount > 3);
  console.log(`\n${results.length} end-to-end steps passed.`);
} finally {
  await browser.close();
  server.close();
}
