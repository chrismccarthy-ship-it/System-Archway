// Runs Archway's REAL rule engine on the server.
//
// The code that executes is the inline <script> of public/index.html, byte for byte,
// inside a node:vm context with a stub DOM. There is no second copy of the rules:
// change a rule in index.html and the server, the agent's tool and the evals all change.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { makeStubDocument, makeAbsorber } from './stub_dom.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const INDEX_HTML = path.join(HERE, '..', 'public', 'index.html');

/** Pull the page's main inline script (the first attribute-less <script>) out of index.html. */
export function extractInlineScript(htmlPath = INDEX_HTML) {
  const html = readFileSync(htmlPath, 'utf8');
  const open = html.indexOf('<script>');
  if (open < 0) throw new Error('inline <script> not found in ' + htmlPath);
  const close = html.indexOf('</script>', open);
  if (close < 0) throw new Error('unterminated inline <script> in ' + htmlPath);
  const lineOffset = html.slice(0, open).split('\n').length - 1;
  return { code: html.slice(open + '<script>'.length, close), lineOffset };
}

function boot(htmlPath) {
  const { code, lineOffset } = extractInlineScript(htmlPath);
  const dom = makeStubDocument();
  const sandbox = {
    document: dom.document,
    location: { search: '', href: 'http://localhost/index.html', hash: '' },
    navigator: { userAgent: 'archway-server', clipboard: makeAbsorber('clipboard') },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    addEventListener() {}, removeEventListener() {}, postMessage() {},
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    fetch: () => Promise.reject(new Error('network disabled in the server engine')),
    URLSearchParams, URL, TextEncoder, TextDecoder, console,
    btoa: globalThis.btoa, atob: globalThis.atob, crypto: globalThis.crypto,
    Image: function () { return makeAbsorber('Image'); },
    FileReader: function () { return makeAbsorber('FileReader'); },
    Blob: globalThis.Blob, innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1,
  };
  sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  new vm.Script(code, { filename: htmlPath, lineOffset }).runInContext(ctx);
  const api = new vm.Script(`({
    get state(){ return state }, get riskResults(){ return riskResults },
    LIVE, TYPEMAP, CATS, LANES, catToLane, PROTOCOLS, MODE_LABEL,
    deserialize: (txt) => deserialize(txt),
    serialize: () => serialize(),
    runAnalysis: () => { runAnalysis(true); return riskResults; },
    refsFor: (t) => refsFor(t),
    renderAnalysisHTML: () => { renderAnalysis(); return document.querySelector('#rbody').innerHTML; },
    computeAutoLayout: (m) => computeAutoLayout(m),
    buildFromText: (q) => buildFromText(q),
    isBuildRequest: (q) => isBuildRequest(q),
    loadTemplate: (k) => loadTemplate(k),
  })`, { filename: 'archway_engine_api.js' }).runInContext(ctx);
  return { api, dom };
}

const plain = (v) => JSON.parse(JSON.stringify(v));
const stripTags = (s) => String(s ?? '').replace(/<[^>]+>/g, '');

export function createEngine(htmlPath = INDEX_HTML) {
  const { api, dom } = boot(htmlPath);
  api.LIVE.on = false; // design-time rules only, so results are deterministic

  function collect() {
    const R = api.runAnalysis();
    const nodeName = (id) => { const n = api.state.nodes.find((x) => x.id === id); return n ? n.name : id; };
    const edgeText = (id) => {
      const e = api.state.edges.find((x) => x.id === id);
      return e ? `${e.s} -> ${e.t} (${e.protocol})` : id;
    };
    const findings = R.map((r) => ({
      severity: r.sev,
      title: r.title,
      description: stripTags(r.desc),
      recommendation: stripTags(r.rec),
      nodes: [...r.nodes],
      nodeNames: [...r.nodes].map(nodeName),
      edges: [...r.edges].map(edgeText),
      references: [...api.refsFor(r.title)].map(stripTags),
    }));
    const counts = { high: 0, medium: 0, low: 0, pass: 0 };
    findings.forEach((f) => { counts[f.severity] = (counts[f.severity] || 0) + 1; });
    // The health score lives in the page's render code, so read it back from the real render.
    const m = /class="scorebadge"[^>]*>(\d+)</.exec(api.renderAnalysisHTML());
    const score = m ? +m[1] : Math.max(20, 100 - 22 * counts.high - 9 * counts.medium);
    return { score, counts, findings };
  }

  return {
    /** Import Archway JSON through the page's own deserialize() and return the real findings. */
    analyze(archwayJson) {
      const obj = typeof archwayJson === 'string' ? JSON.parse(archwayJson) : archwayJson;
      // Always send a name and industry: deserialize() keeps the previous ones otherwise.
      api.deserialize(JSON.stringify({ name: 'Untitled', industry: 'Financial Services', ...obj }));
      return collect();
    },
    /** Positions from the page's own auto-layout: { nodeId: {x, y} }. */
    layout(archwayJson, mode = 'layer') {
      const obj = typeof archwayJson === 'string' ? JSON.parse(archwayJson) : archwayJson;
      api.deserialize(JSON.stringify({ name: 'Untitled', industry: 'Financial Services', ...obj }));
      return plain(api.computeAutoLayout(mode));
    },
    /** The existing pattern-matching builder, used as the offline baseline in evals. */
    regexBuild(request) {
      api.loadTemplate('bank');
      if (!api.isBuildRequest(request)) return null;
      api.buildFromText(request);
      return JSON.parse(api.serialize());
    },
    template(key) { api.loadTemplate(key); return JSON.parse(api.serialize()); },
    catalog() {
      return plain(Object.values(api.TYPEMAP).map((t) => ({
        type: t.t, name: t.n, category: t.cat, lane: api.catToLane[t.cat], description: t.d || '',
      })));
    },
    protocols: () => plain(api.PROTOCOLS),
    modes: () => Object.keys(plain(api.MODE_LABEL)),
  };
}

let singleton = null;
/** One engine per process. Calls are synchronous, so requests cannot interleave inside it. */
export function getEngine() {
  if (!singleton) singleton = createEngine();
  return singleton;
}
