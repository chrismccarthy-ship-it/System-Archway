/* Archway import review.
 *
 * Loaded as a module after the page's own script. It owns the import experience:
 *
 *   - sends an uploaded image or PDF page to the Archway server for extraction (never to a
 *     model provider directly, and never with a key in the browser);
 *   - turns Draw.io and Mermaid parses into the same Import Proposal;
 *   - shows every proposal for review. Accept applies it; Reject changes nothing;
 *   - keeps "unknown" unknown: on the canvas, in the inspector and in exported JSON.
 *
 * The page's rule engine and scoring are not touched. serialize() and deserialize() are wrapped,
 * not edited, so the unknown-value bookkeeping can move into architecture-core later.
 */
import {
  proposalFromGraph, proposalToArchway, unknownPlan, canonicalize, evidenceGaps, createTransactions, contentHash,
  EDGE_FIELDS, CLASSIFICATION_FIELDS, EVIDENCE_ONLY_FIELDS, UNKNOWN_LABEL, VERIFICATION, STATUS,
} from './import/proposal-core.mjs';

/* global state, TYPEMAP, PROTOCOLS, MODE_LABEL, catToLane */
const $id = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m) => { if (window.toast) window.toast(m); };

// The inspector's own option lists (the page keeps them inline). Third copy, with lib/schema.mjs;
// architecture-core should become the one source.
const AUTH = ['OAuth 2.0', 'mTLS + OAuth 2.0', 'mTLS', 'Named Credential (per-user OAuth)', 'API Key', 'SASL/SCRAM', 'WS-Security', 'Service Account', 'IAM Role', 'MFA', 'Biometric / MFA', 'SSO', 'None'];
const ENCRYPTION = ['TLS 1.3', 'TLS 1.2', 'mTLS', 'Field-level + TLS', 'None'];
const vocabulary = () => ({ types: Object.keys(TYPEMAP), protocols: PROTOCOLS, modes: Object.keys(MODE_LABEL), auth: AUTH, encryption: ENCRYPTION });
const catalog = () => Object.fromEntries(Object.entries(TYPEMAP).map(([t, m]) => [t, { category: m.cat, lane: catToLane[m.cat] || 'app', description: m.d || '' }]));
const FIELD_LABEL = { protocol: 'Protocol', communicationType: 'Communication', authentication: 'Authentication', encryption: 'Encryption', pii: 'Contains PII', financial: 'Financial data', payload: 'Payload', direction: 'Direction', latency: 'Latency', volume: 'Volume', type: 'Component type' };
const VIEW_KEY = Object.fromEntries([...EDGE_FIELDS.map(([k, v]) => [k, v]), ...CLASSIFICATION_FIELDS]);
const PLACEHOLDER = Object.fromEntries(EDGE_FIELDS.map(([k, , ph]) => [k, ph]));

const S = { server: null, pending: null, proposal: null, busy: false, pdf: null };

/* ------------------------------------------------------------------------------------------
 * Unknown values on the canvas, and lossless export and import
 * ---------------------------------------------------------------------------------------- */

const originalSerialize = window.serialize;
const originalDeserialize = window.deserialize;

/** The unknown fields currently on the canvas, keyed by id. */
function currentPlan() {
  // A field stops being unknown as soon as it holds a real value, however that value got there
  // (the inspector, the assistant, a script). The list is a claim about the canvas, so check it.
  const plan = { nodes: {}, edges: {} };
  for (const n of state.nodes) {
    if (n.unk && n.unk.includes('type') && n.type !== 'custom-app') delete n.unk;
    if (n.unk && n.unk.length) plan.nodes[n.id] = [...n.unk];
  }
  for (const e of state.edges) {
    if (!e.unk) continue;
    e.unk = e.unk.filter((f) => {
      if (f === 'pii' || f === 'financial') return e[VIEW_KEY[f]] === null || e[VIEW_KEY[f]] === undefined;
      if (f === 'protocol' || f === 'authentication' || f === 'encryption') return e[VIEW_KEY[f]] === UNKNOWN_LABEL;
      return true;
    });
    if (e.unk.length) plan.edges[e.id] = [...e.unk]; else delete e.unk;
  }
  return plan;
}
function prunedProvenance() {
  const p = state.provenance;
  if (!p) return null;
  const nodes = {}, edges = {};
  for (const n of state.nodes) if (p.nodes && p.nodes[n.id]) nodes[n.id] = p.nodes[n.id];
  for (const e of state.edges) if (p.edges && p.edges[e.id]) edges[e.id] = p.edges[e.id];
  return { ...p, nodes, edges };
}

/** Export: unknown fields are written as null, and evidence travels with the architecture. */
window.serialize = function serializeWithUnknowns() {
  const obj = JSON.parse(originalSerialize());
  return JSON.stringify(canonicalize(obj, currentPlan(), prunedProvenance()), null, 2);
};

/** Import: a null or missing value is unknown. The page's loader fills defaults; this takes them back out. */
window.deserialize = function deserializeWithUnknowns(text) {
  const obj = JSON.parse(text);
  const plan = unknownPlan(obj);
  originalDeserialize(text);
  for (const n of state.nodes) { if (plan.nodes[n.id]) n.unk = [...plan.nodes[n.id]]; else delete n.unk; }
  for (const e of state.edges) {
    const u = plan.edges[e.id];
    if (!u) { delete e.unk; continue; }
    e.unk = [...u];
    for (const f of u) {
      if (f === 'pii' || f === 'financial') e[VIEW_KEY[f]] = null; // unknown is not false
      else e[VIEW_KEY[f]] = PLACEHOLDER[f];
    }
  }
  state.provenance = obj.provenance && typeof obj.provenance === 'object' ? obj.provenance : null;
  if (window.runAnalysis) window.runAnalysis(true);
  if (window.render) window.render();
  if (window.renderRight) window.renderRight();
};

/** A person set this property in the inspector. It is no longer unknown, and it is their statement. */
function markKnown(item, kind, field) {
  if (!item.unk || !item.unk.includes(field)) return;
  item.unk = item.unk.filter((f) => f !== field);
  if (!item.unk.length) delete item.unk;
  const rec = state.provenance && state.provenance[kind] && state.provenance[kind][item.id];
  if (rec) {
    rec.properties = rec.properties || {};
    rec.properties[field] = { status: STATUS.STATED, evidence: [], verification: VERIFICATION.HUMAN_CONFIRMED };
  }
  updateGapChip();
}

/* ------------------------------------------------------------------------------------------
 * Transactions: one replaceable adapter. Reads and writes go through the wrapped functions.
 * ---------------------------------------------------------------------------------------- */

const tx = createTransactions({ read: () => window.serialize(), write: (text) => window.deserialize(text), revisionOf: contentHash });

/* ------------------------------------------------------------------------------------------
 * Server
 * ---------------------------------------------------------------------------------------- */

function passcode() { try { return sessionStorage.getItem('archway.passcode') || ''; } catch (_) { return S._pass || ''; } }
function setPasscode(v) { S._pass = v; try { sessionStorage.setItem('archway.passcode', v); } catch (_) { /* private mode */ } }
async function post(path, body) {
  const send = () => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(passcode() ? { 'X-Archway-Passcode': passcode() } : {}) }, body: JSON.stringify(body) });
  let res = await send();
  if (res.status === 401) {
    const given = window.prompt('This Archway is protected. Enter the passcode:');
    if (!given) throw new Error('A passcode is required.');
    setPasscode(given.trim());
    res = await send();
    if (res.status === 401) { setPasscode(''); throw new Error('That passcode was not accepted.'); }
  }
  return res;
}
const providerName = (p) => ({ openai: 'OpenAI', anthropic: 'Anthropic' }[p] || p || 'the model provider');
const stripDataUrl = (d) => { const m = /^data:([^;,]+);base64,(.*)$/.exec(d); return m ? { mediaType: m[1], data: m[2] } : null; };

/* ------------------------------------------------------------------------------------------
 * Upload handling
 * ---------------------------------------------------------------------------------------- */

function setStatus(text) { const el = $id('imp-status'); if (el) el.textContent = text; }

/** The panel under the underlay note: says who the upload would be sent to, and sends it on request. */
function renderSendPanel() {
  const box = $id('imp-ai');
  if (!box) return;
  const srv = S.server;
  if (!S.pending) { box.innerHTML = ''; return; }
  if (!srv) { box.textContent = 'AI extraction is not available: the Archway server could not be reached. The underlay still works for tracing by hand.'; return; }
  if (srv.locked) { box.textContent = 'AI extraction is switched off on this server until a passcode is set. The underlay still works for tracing by hand.'; return; }
  if (!srv.enabled) { box.textContent = `AI extraction is not configured on this server (no key for ${providerName(srv.provider)}). The underlay still works for tracing by hand.`; return; }
  const what = S.pending.kind === 'pdf' ? `page ${S.pending.page} of this PDF (its text and a picture of the page)` : 'this image';
  box.innerHTML = `
    <div style="color:var(--text);line-height:1.55">Extraction sends ${esc(what)} through the Archway server to <b>${esc(providerName(srv.provider))}</b> (${esc(srv.model || 'default model')}). Nothing else on the canvas is sent, and no other provider is used if it fails.</div>
    <button class="btn primary" id="imp-send" style="margin-top:9px">Send to ${esc(providerName(srv.provider))} and extract</button>
    <div style="margin-top:7px;font-size:10.5px;color:var(--faint);line-height:1.5">You get a proposal to review. Nothing changes on the canvas until you accept it.</div>`;
  $id('imp-send').onclick = sendForExtraction;
}

function onImage(file, dataUrl) {
  const parts = stripDataUrl(dataUrl);
  S.pending = parts ? { kind: 'image', filename: file.name || 'diagram', mediaType: parts.mediaType, data: parts.data } : null;
  S.proposal = null; renderReview();
  if (S.pending && S.pending.mediaType === 'image/svg+xml') {
    S.pending = null;
    const box = $id('imp-ai'); if (box) box.textContent = 'SVG files can be used as a tracing underlay but are not sent for extraction. Use PNG, JPEG, WebP or GIF.';
    return;
  }
  renderSendPanel();
}

let pdfjsPromise = null;
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('./vendor/pdfjs/pdf.min.mjs').then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
      return lib;
    });
  }
  return pdfjsPromise;
}
const readAs = (file, how) => new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(new Error('The file could not be read.')); r[how](file); });

/** Draw one PDF page in the browser: it becomes the tracing underlay and the picture sent with the import. */
async function showPdfPage(page) {
  const pdf = S.pdf;
  const p = await pdf.doc.getPage(page);
  const base = p.getViewport({ scale: 1 });
  const scale = Math.min(2, 1800 / Math.max(base.width, base.height));
  const vp = p.getViewport({ scale });
  const canvasEl = document.createElement('canvas');
  canvasEl.width = Math.round(vp.width); canvasEl.height = Math.round(vp.height);
  const ctx = canvasEl.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvasEl.width, canvasEl.height);
  await p.render({ canvasContext: ctx, viewport: vp, canvas: canvasEl }).promise;
  const dataUrl = canvasEl.toDataURL('image/jpeg', 0.85);
  state.underlay = { src: dataUrl, op: 0.35 };
  if (window.render) window.render();
  const img = stripDataUrl(dataUrl);
  S.pending = { kind: 'pdf', filename: pdf.filename, mediaType: 'application/pdf', data: pdf.data, page, pages: [page], pageImages: [{ page, mediaType: img.mediaType, data: img.data }] };
  const tools = $id('imp-imgtools'); if (tools) tools.style.display = '';
  setStatus(`Page ${page} of ${pdf.doc.numPages} placed as a canvas underlay.`);
  renderSendPanel();
  if (pdf.doc.numPages > 1) {
    const box = $id('imp-ai');
    const pick = document.createElement('div');
    pick.style.cssText = 'margin-bottom:9px;color:var(--mut)';
    pick.innerHTML = `Page <input type="number" id="imp-page" min="1" max="${pdf.doc.numPages}" value="${page}" style="width:64px;background:var(--bg);border:1px solid var(--line2);border-radius:7px;color:var(--text);padding:5px 8px;font-size:12px"> of ${pdf.doc.numPages}`;
    box.prepend(pick);
    $id('imp-page').onchange = (ev) => {
      const n = Math.max(1, Math.min(pdf.doc.numPages, Number(ev.target.value) || 1));
      showPdfPage(n).catch((err) => setStatus('That page could not be drawn: ' + err.message));
    };
  }
}

async function onPdf(file) {
  S.proposal = null; S.pending = null; renderReview(); renderSendPanel();
  const max = (S.server && S.server.maxFileBytes) || 3 * 1024 * 1024;
  if (file.size > max) { setStatus(`This PDF is ${(file.size / 1048576).toFixed(1)} MB. The limit for import is ${(max / 1048576).toFixed(1)} MB.`); return; }
  setStatus('Opening the PDF…');
  try {
    const [lib, dataUrl, bytes] = await Promise.all([loadPdfjs(), readAs(file, 'readAsDataURL'), readAs(file, 'readAsArrayBuffer')]);
    const doc = await lib.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
    S.pdf = { doc, filename: file.name || 'document.pdf', data: stripDataUrl(dataUrl).data };
    await showPdfPage(1);
  } catch (err) {
    setStatus('The PDF could not be opened: ' + (err && err.message ? err.message : err));
  }
}

async function sendForExtraction() {
  if (S.busy || !S.pending) return;
  S.busy = true;
  const btn = $id('imp-send'); if (btn) { btn.disabled = true; btn.textContent = 'Extracting… (usually 10–40 s)'; }
  try {
    const { page, ...upload } = S.pending;
    const res = await post('/api/import/extract', { ...upload, baseRevision: tx.revision() });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.ok) throw new Error(body.error || `The server returned ${res.status}.`);
    S.proposal = body.proposal;
    setStatus('Extraction finished. Review the proposal below.');
    renderReview();
  } catch (err) {
    setStatus('Extraction failed: ' + (err && err.message ? err.message : err) + ' Nothing was changed.');
  } finally {
    S.busy = false;
    if (btn) { btn.disabled = false; btn.textContent = `Send to ${providerName(S.server && S.server.provider)} and extract`; }
  }
}

/** Draw.io and Mermaid: the page parsed the text; this makes the proposal. No server call, no model. */
function proposeGraph(format, rawNodes, rawEdges, { filename = '', text = '' } = {}) {
  const built = proposalFromGraph(rawNodes, rawEdges, {
    format, filename: filename && filename !== 'pasted text' ? filename : `pasted ${format} text`, text, vocabulary: vocabulary(),
    typeOf: (label) => { const t = window.mapLabelToType ? window.mapLabelToType(label) : null; return t && t !== 'custom-app' ? t : null; },
    base: { revision: tx.revision() },
  });
  if (!built.ok) { setStatus('Nothing could be imported: ' + built.errors[0]); return; }
  S.proposal = built.proposal;
  setStatus(`${format === 'drawio' ? 'draw.io' : 'Mermaid'} parsed. Review the proposal below.`);
  renderReview();
}

/* ------------------------------------------------------------------------------------------
 * Review
 * ---------------------------------------------------------------------------------------- */

const unknownChip = '<span class="imp-unk">Unknown</span>';
function propCell(p, quoteOf) {
  if (p.value === null) return unknownChip;
  const v = p.value === true ? 'Yes' : p.value === false ? 'No' : p.value;
  const q = p.evidence.map(quoteOf).filter(Boolean)[0];
  const mark = p.verification === VERIFICATION.SOURCE_TEXT_MATCH ? ' ✓' : '';
  return `<span title="${esc(q ? `Source says: “${q}”${mark ? ' (found in the document text)' : ' (read by the extractor, not checked)'}` : '')}">${esc(v)}${mark}</span>`;
}

function renderReview() {
  const box = $id('imp-review');
  if (!box) return;
  const p = S.proposal;
  if (!p) { box.innerHTML = ''; return; }
  const nameOf = (id) => (p.nodes.find((n) => n.id === id) || {}).name || id;
  const quoteOf = (id) => (p.evidence.find((e) => e.id === id) || {}).quote || '';
  const src = p.sources[0] || {};
  const byAi = p.extraction.provider !== 'none';
  const gaps = p.validation.counts.unknown;
  const list = (title, items, color) => (items && items.length
    ? `<div class="imp-sec"><b${color ? ` style="color:${color}"` : ''}>${esc(title)}</b>${items.map((x) => `<div class="imp-li">• ${esc(x)}</div>`).join('')}</div>` : '');
  box.innerHTML = `
    <div class="imp-card">
      <div class="imp-head">
        <div><b>Import proposal</b> <span class="imp-tag">UNCONFIRMED</span></div>
        <div class="imp-meta">${esc(src.filename || '')}${src.page ? ` · page ${src.page}` : ''} · ${byAi ? `read by ${esc(providerName(p.extraction.provider))} (${esc(p.extraction.model)})` : 'parsed in the browser, no AI'} · ${esc(p.id)}</div>
      </div>
      <div class="imp-note">${byAi ? 'An AI read this document. ' : ''}Check it against the original before you accept. Accepting <b>replaces</b> what is on the canvas (${state.nodes.length} systems, ${state.edges.length} connections) and can be undone. It does not verify anything: every item stays marked unconfirmed, and anything the source does not state stays <b>Unknown</b>.</div>
      <div class="imp-sec"><b>${p.nodes.length} components</b>
        <table class="imp-table"><tr><th>Name as written</th><th>Type (a reading of the label)</th></tr>
        ${p.nodes.map((n) => `<tr><td>${esc(n.name)}</td><td>${n.type.value ? esc((TYPEMAP[n.type.value] || {}).n || n.type.value) : unknownChip}</td></tr>`).join('')}</table></div>
      <div class="imp-sec"><b>${p.edges.length} connections</b>
        <div style="overflow-x:auto"><table class="imp-table"><tr><th>From → to</th><th>Label</th><th>Protocol</th><th>Auth</th><th>Encryption</th><th>PII</th><th>Financial</th></tr>
        ${p.edges.map((e) => `<tr><td>${esc(nameOf(e.source))} → ${esc(nameOf(e.target))}</td><td>${esc(e.label || '—')}</td>${['protocol', 'authentication', 'encryption', 'pii', 'financial'].map((f) => `<td>${propCell(e.properties[f], quoteOf)}</td>`).join('')}</tr>`).join('')}</table></div>
        <div class="imp-meta" style="margin-top:5px">Not stated by the source: authentication on ${gaps.authentication} of ${p.edges.length}, encryption on ${gaps.encryption}, protocol on ${gaps.protocol}, PII on ${gaps.pii}. ✓ means the quoted words were found in the document's own text.</div></div>
      ${list('The validator changed or dropped', p.validation.issues.map((i) => i.message), 'var(--warn)')}
      ${list('Warnings', p.warnings, 'var(--warn)')}
      ${list('Assumptions the extractor made', p.assumptions)}
      ${list('Questions to take back to the document owner', p.unresolvedQuestions)}
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
        <button class="btn primary" id="imp-accept">Accept and replace canvas</button>
        <button class="btn" id="imp-reject">Reject</button>
      </div>
      <div id="imp-decision" class="imp-meta" style="margin-top:8px"></div>
    </div>`;
  $id('imp-accept').onclick = acceptProposal;
  $id('imp-reject').onclick = rejectProposal;
}

function acceptProposal() {
  const p = S.proposal;
  if (!p) return;
  const underlay = state.underlay; // the loader does not touch it, but keep it explicitly for side-by-side checking
  const acceptedAt = new Date().toISOString();
  const result = tx.apply(p, (proposal) => {
    const archway = proposalToArchway(proposal, { catalog: catalog() });
    archway.provenance.accepted = { at: acceptedAt, baseRevision: proposal.base.revision, note: 'Accepted for review. Acceptance does not verify imported properties.' };
    return JSON.stringify(archway);
  });
  if (!result.ok) {
    $id('imp-decision').innerHTML = `<span style="color:var(--bad)">Not applied: ${esc(result.error)}</span>`;
    if (result.code === 'stale_proposal') { $id('imp-accept').disabled = true; }
    return;
  }
  state.underlay = underlay;
  state.imported = true;
  if (window.applyAutoLayout) window.applyAutoLayout(true);
  if (window.runAnalysis) window.runAnalysis(true);
  if (window.render) window.render();
  if (window.fitView) window.fitView();
  S.proposal = { ...p, status: 'accepted' };
  S.lastAccepted = p.id;
  renderReview();
  $id('importdmodal').classList.remove('open');
  updateGapChip();
  toast(`Imported ${p.nodes.length} systems as unconfirmed — check them against the original`);
}

function rejectProposal() {
  const p = S.proposal;
  if (!p) return;
  tx.reject(p); // changes nothing on the canvas
  S.proposal = null;
  renderReview();
  setStatus('Proposal rejected. The canvas was not changed.');
  toast('Import rejected — nothing changed');
}

function undoImport() {
  const r = tx.restore();
  if (!r.ok) { toast(r.error); return; }
  S.lastAccepted = null;
  updateGapChip();
  toast('Import undone — the previous architecture is back');
}

/* ------------------------------------------------------------------------------------------
 * Canvas and inspector: keep unknown visible
 * ---------------------------------------------------------------------------------------- */

function updateGapChip() {
  const bar = $id('toolbar');
  if (!bar) return;
  let chip = $id('imp-gaps');
  const gaps = evidenceGaps(currentPlan());
  const total = gaps.securityGaps + gaps.untypedNodes;
  if (!total && !tx.canRestore()) { if (chip) chip.remove(); return; }
  if (!chip) {
    chip = document.createElement('button');
    chip.id = 'imp-gaps'; chip.className = 'tchip';
    bar.appendChild(chip);
    chip.onclick = showGaps;
  }
  chip.style.display = '';
  chip.textContent = total ? `? ${total} unknown` : '↶ Undo import';
  chip.title = total ? 'Properties the imported source does not establish. The health score does not take them into account yet.' : 'Put back the architecture that was here before the import';
}

function showGaps() {
  const gaps = evidenceGaps(currentPlan());
  const total = gaps.securityGaps + gaps.untypedNodes;
  if (!total) { if (tx.canRestore()) undoImport(); return; }
  const lines = ['protocol', 'authentication', 'encryption', 'pii', 'financial'].filter((f) => gaps.byField[f]).map((f) => `${FIELD_LABEL[f]}: unknown on ${gaps.byField[f]} connection${gaps.byField[f] > 1 ? 's' : ''}`);
  if (gaps.untypedNodes) lines.push(`Component type: unknown on ${gaps.untypedNodes} component${gaps.untypedNodes > 1 ? 's' : ''}`);
  $id('importdmodal').classList.add('open');
  const box = $id('imp-review');
  box.innerHTML = `<div class="imp-card"><div class="imp-head"><div><b>Evidence gaps on the canvas</b></div></div>
    <div class="imp-note">These properties were not established by the imported source. An unknown is not a pass and not a failure, and the health score does not take unknowns into account yet, so read the score as incomplete. Select a connection to set a value you can stand behind.</div>
    <div class="imp-sec">${lines.map((l) => `<div class="imp-li">• ${esc(l)}</div>`).join('')}</div>
    ${tx.canRestore() ? '<button class="btn" id="imp-undo" style="margin-top:10px">Undo the import</button>' : ''}</div>`;
  const undo = $id('imp-undo'); if (undo) undo.onclick = () => { undoImport(); $id('importdmodal').classList.remove('open'); };
}

const originalRender = window.render;
window.render = function renderWithUnknowns(...args) {
  const out = originalRender.apply(this, args);
  try {
    for (const n of state.nodes) {
      const rec = state.provenance && state.provenance.nodes && state.provenance.nodes[n.id];
      if ((n.unk && n.unk.length) || (rec && rec.confirmed === false)) { const g = document.querySelector(`g.node[data-nid="${CSS.escape(n.id)}"]`); if (g) g.classList.add('imp-unconfirmed'); }
    }
    for (const e of state.edges) {
      const rec = state.provenance && state.provenance.edges && state.provenance.edges[e.id];
      if ((e.unk && e.unk.length) || (rec && rec.confirmed === false)) { const g = document.querySelector(`g.edge[data-eid="${CSS.escape(e.id)}"]`); if (g) g.classList.add('imp-unconfirmed'); }
    }
  } catch (_) { /* marking is cosmetic; never break the canvas */ }
  return out;
};

const SELECT_FOR = { protocol: 'ei-proto', communicationType: 'ei-mode', authentication: 'ei-auth', encryption: 'ei-enc', direction: 'ei-dir' };
const originalRenderRight = window.renderRight;
window.renderRight = function renderRightWithUnknowns(...args) {
  const out = originalRenderRight.apply(this, args);
  try { decorateInspector(); } catch (_) { /* never break the inspector */ }
  return out;
};

function decorateInspector() {
  const sel = state.sel;
  if (!sel || state.tab !== 'inspect') return;
  const kind = sel.kind === 'edge' ? 'edges' : 'nodes';
  const item = (sel.kind === 'edge' ? state.edges : state.nodes).find((x) => x.id === sel.id);
  if (!item) return;
  const rec = state.provenance && state.provenance[kind] && state.provenance[kind][item.id];
  const unk = item.unk || [];
  if (!unk.length && !rec) return;
  const rb = $id('rbody');
  if (!rb || rb.querySelector('.imp-banner')) return;
  const ev = (state.provenance && state.provenance.evidence) || [];
  const srcs = (state.provenance && state.provenance.sources) || [];
  const quotes = rec ? [...new Set([...(rec.evidence || []), ...Object.values(rec.properties || {}).flatMap((p) => p.evidence || [])])].map((id) => ev.find((x) => x.id === id)).filter(Boolean) : [];
  const src = rec && srcs.find((s) => s.id === rec.sourceId);
  const banner = document.createElement('div');
  banner.className = 'imp-banner';
  banner.innerHTML = `<b>${rec && rec.confirmed === false ? 'Imported, unconfirmed' : 'Has unknown properties'}</b>`
    + (src ? `<div>Source: ${esc(src.filename || '')}${rec.page ? `, page ${rec.page}` : ''}</div>` : '')
    + (unk.length ? `<div>Not established by the source: ${unk.filter((f) => FIELD_LABEL[f] && !['payload', 'direction', 'latency', 'volume'].includes(f)).map((f) => esc(FIELD_LABEL[f])).join(', ') || 'details'}. Unknown is not “None” and not “No”.</div>` : '')
    + (quotes.length ? `<div>Evidence: ${quotes.slice(0, 4).map((q) => `“${esc(q.quote)}”${q.verification === VERIFICATION.SOURCE_TEXT_MATCH ? ' ✓' : ''}`).join(' · ')}</div>` : '');
  const head = rb.querySelector('.insp-head');
  if (head && head.nextSibling) rb.insertBefore(banner, head.nextSibling); else rb.prepend(banner);

  if (sel.kind === 'edge') {
    for (const [field, id] of Object.entries(SELECT_FOR)) {
      const el = $id(id);
      if (!el) continue;
      if (unk.includes(field)) {
        const opt = document.createElement('option');
        opt.textContent = UNKNOWN_LABEL; opt.value = '__unknown__'; opt.selected = true; opt.disabled = true;
        el.prepend(opt);
        el.value = '__unknown__';
      }
      // Capture phase: record the human decision before the page's own handler redraws.
      el.addEventListener('change', () => markKnown(item, 'edges', field), true);
    }
    for (const [field, id] of [['pii', 'ei-pii'], ['financial', 'ei-fin']]) {
      const el = $id(id);
      if (!el) continue;
      if (unk.includes(field)) {
        const tag = document.createElement('span');
        tag.className = 'imp-unk'; tag.style.marginRight = '8px'; tag.textContent = UNKNOWN_LABEL;
        el.parentNode.insertBefore(tag, el);
      }
      el.addEventListener('click', () => markKnown(item, 'edges', field), true);
    }
    for (const [field, id] of [['payload', 'ei-payload'], ['latency', 'ei-lat'], ['volume', 'ei-vol']]) {
      const el = $id(id);
      if (el) el.addEventListener('input', () => markKnown(item, 'edges', field), true);
    }
  }
}

/* ------------------------------------------------------------------------------------------
 * Start
 * ---------------------------------------------------------------------------------------- */

const style = document.createElement('style');
style.textContent = `
.imp-card{border:1px solid var(--line2);border-radius:11px;padding:13px 14px;font-size:12px;line-height:1.55;color:var(--text)}
.imp-head{display:flex;flex-direction:column;gap:2px;margin-bottom:8px}
.imp-tag{font-family:var(--mono);font-size:9px;letter-spacing:.06em;color:var(--warn);border:1px solid var(--warn);border-radius:5px;padding:1px 5px;margin-left:6px}
.imp-meta{font-family:var(--mono);font-size:10px;color:var(--faint);line-height:1.6}
.imp-note{color:var(--mut);font-size:11.5px;margin-bottom:10px}
.imp-sec{margin-top:10px}.imp-li{color:var(--mut);font-size:11.5px;margin-top:2px}
.imp-table{width:100%;border-collapse:collapse;margin-top:5px;font-size:11.5px}
.imp-table th{text-align:left;font-family:var(--mono);font-size:9.5px;color:var(--faint);font-weight:500;padding:3px 8px 3px 0;border-bottom:1px solid var(--line)}
.imp-table td{padding:4px 8px 4px 0;border-bottom:1px solid var(--line);vertical-align:top}
.imp-unk{font-family:var(--mono);font-size:9.5px;color:var(--warn);border:1px dashed var(--warn);border-radius:5px;padding:0 5px;white-space:nowrap}
.imp-banner{border:1px dashed var(--warn);border-radius:9px;padding:8px 10px;margin:8px 0;font-size:11px;line-height:1.55;color:var(--mut)}
.imp-banner b{color:var(--warn);font-family:var(--mono);font-size:9.5px;letter-spacing:.05em;text-transform:uppercase}
g.imp-unconfirmed rect:first-of-type{stroke-dasharray:5 4}
g.edge.imp-unconfirmed text{font-style:italic}`;
document.head.appendChild(style);

window.ArchwayImport = {
  onOpen() { renderSendPanel(); renderReview(); },
  onImage, onPdf, proposeGraph,
  // For tests and for the console.
  get proposal() { return S.proposal; },
  revision: () => tx.revision(),
  accept: acceptProposal, reject: rejectProposal, undo: undoImport,
  setProposal(p) { S.proposal = p; renderReview(); },
};

fetch('/api/health').then((r) => (r.ok ? r.json() : null)).then((h) => { S.server = h && h.import ? h.import : null; renderSendPanel(); }).catch(() => { S.server = null; });
updateGapChip();
