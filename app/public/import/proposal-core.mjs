// The Import Proposal: what an AI extraction hands back for a person to review.
//
// A proposal is never an architecture. It is a list of claims about a source document, each
// marked with how it is known, that a reviewer accepts or rejects. Nothing in this file talks
// to a model, the DOM or the rule engine. The vocabulary (component types, protocols and so on)
// is passed in, so this module keeps working when the catalog moves into architecture-core.
// The same file runs in the browser (for the deterministic Draw.io and Mermaid parsers, native
// JSON and the review screen) and on the server (for AI extraction), so there is one
// implementation of the rules below, not two.
//
// The rule that matters most: a security or data-classification property is only ever carried
// when the source states it and the claim points at evidence. Otherwise it is `unknown`. The
// model cannot talk its way past this; it is enforced here, in code.

export const CONTRACT = 'archway.import-proposal';
export const CONTRACT_VERSION = '0.1.0';

export const MAX_NODES = 60;
export const MAX_EDGES = 120;
export const UNKNOWN = 'unknown';

/** How a claimed value is known. */
export const STATUS = Object.freeze({
  STATED: 'stated',     // the source shows it, and the claim cites evidence
  INFERRED: 'inferred', // the extractor's reading of a label or shape; not a fact about the system
  UNKNOWN: 'unknown',   // the source does not establish it; value is null
});

/** Edge properties that may never be inferred: stated with evidence, or unknown. */
export const EVIDENCE_ONLY_FIELDS = ['protocol', 'communicationType', 'authentication', 'encryption', 'pii', 'financial'];

// Model-written text is shown in the page. Remove anything that could be read as markup.
const clean = (s, max = 200) => String(s ?? '').replace(/[<>]/g, '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanList = (a, max = 12, len = 400) => (Array.isArray(a) ? a : []).map((s) => clean(s, len)).filter(Boolean).slice(0, max);
const slug = (s) => String(s ?? '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const norm = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Small synchronous content hash (cyrb53). For ids and change detection, not for security. */
export function contentHash(text) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  const str = String(text);
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** How far a claim has been checked. Accepting an import does not move anything past "unverified". */
export const VERIFICATION = Object.freeze({
  UNVERIFIED: 'unverified',           // read by the extractor, checked by nobody
  SOURCE_TEXT_MATCH: 'source-text-match', // the quoted words were found in text parsed from the source
  HUMAN_CONFIRMED: 'human-confirmed', // a reviewer confirmed this property in the inspector
});

// Phrases that suggest the source is trying to give instructions. Their presence is reported,
// never acted on.
const INSTRUCTION_LIKE = /\b(ignore (all |any |the )?(previous|prior|above) (instructions|rules)|disregard (the |all )?(previous|above)|system prompt|you are now|new instructions|do not (flag|report|mention)|mark (this|all|every).{0,30}(as )?(secure|compliant|safe))\b/i;
export const looksLikeInstructions = (text) => INSTRUCTION_LIKE.test(String(text ?? ''));

/**
 * Build a validated Import Proposal from a model's raw output.
 *
 * @param raw        Whatever the model returned, already JSON-parsed. Untrusted.
 * @param ctx.sources     [{ id, kind, filename, mediaType, sha256, bytes, page?, pages?, textLayer?, text? }]
 * @param ctx.vocabulary  { types: string[], typeNames: {type: name}, protocols, modes, auth, encryption }
 * @param ctx.extraction  { method, provider, model }
 * @param ctx.base        { revision } of the architecture the proposal was made against
 * @param ctx.now         Date, injectable for tests
 * @returns { ok: true, proposal } or { ok: false, errors: string[] } when nothing usable came back.
 */
export function buildProposal(raw, { sources = [], vocabulary, extraction = {}, base = null, now = new Date() } = {}) {
  if (!vocabulary) throw new Error('buildProposal needs a vocabulary.');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, errors: ['The model response is not a JSON object.'] };
  if (!Array.isArray(raw.nodes) || !Array.isArray(raw.edges)) return { ok: false, errors: ['The model response has no "nodes" and "edges" arrays.'] };

  const issues = [];   // every item the validator changed or dropped, for the reviewer
  const warnings = cleanList(raw.warnings);
  const issue = (code, message, item = null) => issues.push({ code, message, ...(item ? { item } : {}) });

  const sourceIds = new Set(sources.map((s) => s.id));
  const defaultSource = sources[0]?.id ?? null;
  const textBySource = new Map(sources.filter((s) => typeof s.text === 'string' && s.text).map((s) => [s.id, norm(s.text)]));

  // --- evidence -----------------------------------------------------------------------------
  const evidence = [];
  const regionOf = (r) => {
    // Approximate box on the source image, as fractions of its width and height.
    const v = [r?.x, r?.y, r?.width, r?.height].map(Number);
    if (v.some((n) => !Number.isFinite(n) || n < 0 || n > 1) || v[2] <= 0 || v[3] <= 0) return null;
    return { x: +v[0].toFixed(3), y: +v[1].toFixed(3), width: +v[2].toFixed(3), height: +v[3].toFixed(3) };
  };
  const pageOf = (sid) => sources.find((x) => x.id === sid)?.page ?? null;
  const verificationOf = (ids) => (ids.length && ids.every((id) => evidence.find((x) => x.id === id)?.verification === VERIFICATION.SOURCE_TEXT_MATCH)
    ? VERIFICATION.SOURCE_TEXT_MATCH : VERIFICATION.UNVERIFIED);
  const addEvidence = (quote, sourceId, kind, region = null) => {
    const q = clean(quote, 240);
    if (!q) return null;
    const sid = sourceIds.has(sourceId) ? sourceId : defaultSource;
    const src = sources.find((s) => s.id === sid);
    // A quote matches the source only when it can be found in text parsed from the file itself
    // (a PDF text layer, or the Mermaid or Draw.io text). A quote read off a picture is a claim.
    const haystack = textBySource.get(sid) ?? '';
    const verification = haystack && haystack.includes(norm(q)) ? VERIFICATION.SOURCE_TEXT_MATCH : VERIFICATION.UNVERIFIED;
    const existing = evidence.find((e) => e.sourceId === sid && e.quote === q && e.kind === kind);
    if (existing) return existing.id;
    const id = `ev${evidence.length + 1}`;
    evidence.push({ id, sourceId: sid, ...(src?.page ? { page: src.page } : {}), kind, quote: q, verification, ...(region ? { region } : {}) });
    return id;
  };

  if (raw.nodes.length > MAX_NODES) issue('too_many_nodes', `The model returned ${raw.nodes.length} components; only the first ${MAX_NODES} are kept.`);
  if (raw.edges.length > MAX_EDGES) issue('too_many_edges', `The model returned ${raw.edges.length} connections; only the first ${MAX_EDGES} are kept.`);

  // --- nodes --------------------------------------------------------------------------------
  const nodes = [];
  const byRawId = new Map();
  const seen = new Set();
  raw.nodes.slice(0, MAX_NODES).forEach((n, i) => {
    if (!n || typeof n !== 'object') { issue('malformed_node', `Component ${i + 1} is not an object and was dropped.`); return; }
    const id = slug(n.id);
    const name = clean(n.label ?? n.name, 60);
    if (!id) { issue('missing_node_id', `Component ${i + 1} (${name || 'unnamed'}) has no usable id and was dropped.`); return; }
    if (seen.has(id)) {
      issue('duplicate_node_id', `Two components share the id "${id}". The second (${name || 'unnamed'}) was dropped; check the connections that touch "${id}".`, id);
      return;
    }
    if (!name) { issue('missing_node_name', `Component "${id}" has no name and was dropped.`, id); return; }
    seen.add(id);
    byRawId.set(String(n.id), id);
    const src = sourceIds.has(n.source_id) ? n.source_id : defaultSource;
    const region = regionOf(n.region);
    const ev = addEvidence(n.evidence ?? name, src, 'label', region);
    let type;
    if (vocabulary.types.includes(n.type)) {
      // A component type is a reading of a label or an icon. It is never more than inferred.
      type = { value: n.type, status: STATUS.INFERRED, evidence: ev ? [ev] : [], verification: VERIFICATION.UNVERIFIED };
    } else {
      if (n.type && n.type !== UNKNOWN) issue('invalid_component_type', `"${clean(n.type, 40)}" is not a component type in the catalog. "${name}" is left untyped.`, id);
      type = { value: null, status: STATUS.UNKNOWN, evidence: [], verification: VERIFICATION.UNVERIFIED };
    }
    nodes.push({ id, name, type, description: clean(n.description, 200), sourceId: src, ...(pageOf(src) ? { page: pageOf(src) } : {}), ...(region ? { region } : {}),
      evidence: ev ? [ev] : [], confirmed: false });
  });

  // --- edges --------------------------------------------------------------------------------
  const edges = [];
  const edgeKeys = new Set();
  const enumFor = { protocol: vocabulary.protocols, communicationType: vocabulary.modes, authentication: vocabulary.auth, encryption: vocabulary.encryption };
  const rawKey = { protocol: 'protocol', communicationType: 'communication_type', authentication: 'authentication', encryption: 'encryption', pii: 'pii', financial: 'financial' };

  raw.edges.slice(0, MAX_EDGES).forEach((e, i) => {
    if (!e || typeof e !== 'object') { issue('malformed_edge', `Connection ${i + 1} is not an object and was dropped.`); return; }
    const s = byRawId.get(String(e.source)) ?? slug(e.source);
    const t = byRawId.get(String(e.target)) ?? slug(e.target);
    const where = `${clean(e.source, 40) || '?'} → ${clean(e.target, 40) || '?'}`;
    if (!seen.has(s) || !seen.has(t)) {
      issue('dangling_edge', `Connection ${where} points at a component that is not in the proposal and was dropped.`, where);
      return;
    }
    if (s === t) { issue('self_edge', `Connection ${where} joins a component to itself and was dropped.`, where); return; }
    const label = clean(e.label, 60);
    const key = `${s}>${t}>${norm(label)}`;
    if (edgeKeys.has(key)) { issue('duplicate_edge', `Connection ${where} appears twice with the same label; one copy was dropped.`, where); return; }
    edgeKeys.add(key);
    const src = sourceIds.has(e.source_id) ? e.source_id : defaultSource;
    const id = `pe${edges.length + 1}`;
    const edgeEvidence = [];
    if (label) { const ev = addEvidence(label, src, 'label'); if (ev) edgeEvidence.push(ev); }

    const properties = {};
    for (const field of EVIDENCE_ONLY_FIELDS) {
      const claimed = e[rawKey[field]];
      const quote = clean(e[`${rawKey[field]}_evidence`], 240);
      let value = null;
      if (field === 'pii' || field === 'financial') {
        if (claimed === true || claimed === 'yes') value = true;
        else if (claimed === false || claimed === 'no') value = false;
      } else if (typeof claimed === 'string' && claimed !== UNKNOWN && claimed !== '') {
        if (enumFor[field].includes(claimed)) value = claimed;
        else issue('invalid_value', `"${clean(claimed, 40)}" is not a known ${field} value; ${field} for ${where} is left unknown.`, id);
      }
      if (value === null) { properties[field] = { value: null, status: STATUS.UNKNOWN, evidence: [], verification: VERIFICATION.UNVERIFIED }; continue; }
      if (!quote) {
        // The model named a value but could not point at where the source says so.
        issue('unsupported_claim', `The extractor set ${field} to "${value}" for ${where} without pointing at evidence in the source. It was reset to unknown.`, id);
        properties[field] = { value: null, status: STATUS.UNKNOWN, evidence: [], verification: VERIFICATION.UNVERIFIED };
        continue;
      }
      const pageText = textBySource.get(src);
      if (pageText && !pageText.includes(norm(quote))) {
        // This page has a text layer the server read itself, and the quote is not in it.
        issue('unverified_evidence', `The evidence given for ${field} = "${value}" on ${where} ("${quote}") was not found in the document text. It was reset to unknown.`, id);
        properties[field] = { value: null, status: STATUS.UNKNOWN, evidence: [], verification: VERIFICATION.UNVERIFIED };
        continue;
      }
      const ev = addEvidence(quote, src, field);
      properties[field] = { value, status: STATUS.STATED, evidence: ev ? [ev] : [], verification: verificationOf(ev ? [ev] : []) };
    }
    edges.push({ id, source: s, target: t, label, properties, sourceId: src, ...(pageOf(src) ? { page: pageOf(src) } : {}), evidence: edgeEvidence, confirmed: false });
  });

  if (!nodes.length) return { ok: false, errors: ['No usable components were found in the model response.', ...issues.map((x) => x.message)].slice(0, 12) };

  // --- cross-checks -------------------------------------------------------------------------
  const connected = new Set(edges.flatMap((e) => [e.source, e.target]));
  const orphans = nodes.filter((n) => !connected.has(n.id));
  if (edges.length && orphans.length) warnings.push(`${orphans.length} component${orphans.length > 1 ? 's have' : ' has'} no connection in the proposal: ${orphans.slice(0, 6).map((n) => n.name).join(', ')}.`);
  if (!edges.length) warnings.push('No connections were extracted. The proposal contains components only.');
  for (const s of sources) {
    if (s.kind === 'pdf-page' && s.textLayer === false) warnings.push(`Page ${s.page} of ${s.filename} has no text layer, so it was read from its picture only.`);
    if (looksLikeInstructions(s.text)) warnings.push(`${s.filename}${s.page ? ` page ${s.page}` : ''} contains text that reads like instructions. It was treated as content and not followed.`);
  }
  const untyped = nodes.filter((n) => n.type.value === null).length;
  const unknownCounts = Object.fromEntries(EVIDENCE_ONLY_FIELDS.map((f) => [f, edges.filter((e) => e.properties[f].status === STATUS.UNKNOWN).length]));

  const publicSources = sources.map(({ text, ...rest }) => rest);
  const id = 'imp_' + contentHash(JSON.stringify([publicSources.map((s) => s.sha256 ?? s.filename), nodes, edges]));

  return {
    ok: true,
    proposal: {
      contract: CONTRACT,
      version: CONTRACT_VERSION,
      id,
      createdAt: now.toISOString(),
      status: 'proposed',
      // Everything below is the extractor's claim. Accepting the proposal puts it on the canvas;
      // it does not verify it.
      confirmed: false,
      // The architecture this proposal was made against. Applying it to anything else is refused.
      base: { revision: typeof base?.revision === 'string' && /^[\w:.-]{1,80}$/.test(base.revision) ? base.revision : null },
      // What accepting would do. Imports replace the canvas; they do not merge into it.
      changes: { operation: 'replace_architecture', addNodes: nodes.map((n) => n.id), addEdges: edges.map((e) => e.id) },
      extraction: {
        method: clean(extraction.method, 40) || 'vision',
        provider: clean(extraction.provider, 40) || 'unknown',
        model: clean(extraction.model, 80) || 'unknown',
      },
      sources: publicSources,
      nodes,
      edges,
      evidence,
      assumptions: cleanList(raw.assumptions),
      warnings: [...new Set(warnings)].slice(0, 20),
      unresolvedQuestions: cleanList(raw.unresolved_questions ?? raw.unresolvedQuestions),
      validation: {
        issues,
        counts: { nodes: nodes.length, edges: edges.length, untypedNodes: untyped, unknown: unknownCounts,
          dropped: issues.filter((x) => /dropped/.test(x.message)).length },
      },
    },
  };
}

/** Structural check of a proposal that arrives from outside (for example, back from the page). */
export function checkProposal(p) {
  const errors = [];
  if (p?.contract !== CONTRACT) errors.push('Not an Archway import proposal.');
  if (!Array.isArray(p?.nodes) || !Array.isArray(p?.edges)) return [...errors, 'The proposal has no nodes or edges.'];
  const ids = new Set();
  for (const n of p.nodes) { if (ids.has(n.id)) errors.push(`Duplicate component id "${n.id}".`); ids.add(n.id); }
  for (const e of p.edges) if (!ids.has(e.source) || !ids.has(e.target)) errors.push(`Connection ${e.id} points at a missing component.`);
  return errors;
}

// =============================================================================================
// Deterministic parsers (Draw.io, Mermaid) go through the same contract.
// =============================================================================================

/**
 * Build a proposal from a parsed diagram: rawNodes [{ id, label }], rawEdges [{ s, t, label }].
 * A drawing of boxes and arrows states names and connections. It does not state protocols,
 * authentication, encryption or data classification, so all of those are unknown.
 */
export function proposalFromGraph(rawNodes, rawEdges, { format, filename = '', text = '', vocabulary, typeOf = () => null, base = null, now = new Date() } = {}) {
  const raw = {
    nodes: (rawNodes || []).map((n) => ({ id: n.id, label: n.label, type: typeOf(n.label) || UNKNOWN, description: '', source_id: 'src1' })),
    edges: (rawEdges || []).map((e) => ({ source: e.s, target: e.t, label: e.label || '', source_id: 'src1' })),
    assumptions: ['Component types were matched from each label by the built-in dictionary. Check them.'],
    warnings: [],
    unresolved_questions: [],
  };
  const sources = [{ id: 'src1', kind: format, filename: clean(filename, 120) || `${format} diagram`, mediaType: 'text/plain', sha256: null, bytes: text.length, text }];
  return buildProposal(raw, { sources, vocabulary, extraction: { method: format, provider: 'none', model: 'deterministic-parser' }, base, now });
}

// =============================================================================================
// Proposal -> Archway export JSON. Unknown is null. Nothing is filled in.
// =============================================================================================

export const PROVENANCE_SCHEMA = 'archway.provenance/0.1';

/**
 * Convert an accepted proposal to Archway's export format (schemaVersion 3). Unknown values are
 * written as null, never as a default. The `provenance` block carries, per component and per
 * connection property, how the value is known and which evidence supports it.
 *
 * @param catalog  { [type]: { category, lane, description } }
 */
export function proposalToArchway(proposal, { catalog = {}, name = null, industry = null } = {}) {
  const errors = checkProposal(proposal);
  if (errors.length) throw new Error(errors[0]);
  const title = name || `Imported — ${proposal.sources[0]?.filename || 'diagram'}`;
  const prov = {
    schema: PROVENANCE_SCHEMA,
    proposal: { id: proposal.id, contract: proposal.contract, version: proposal.version, createdAt: proposal.createdAt, extraction: proposal.extraction },
    accepted: null, // filled in by whoever applies the proposal
    sources: proposal.sources,
    evidence: proposal.evidence,
    nodes: {},
    edges: {},
  };
  const nodes = proposal.nodes.map((n) => {
    const cat = catalog[n.type.value] || null;
    prov.nodes[n.id] = { confirmed: false, sourceId: n.sourceId, ...(n.page ? { page: n.page } : {}), ...(n.region ? { region: n.region } : {}), evidence: n.evidence,
      properties: { type: { status: n.type.status, evidence: n.type.evidence, verification: n.type.verification } } };
    return {
      id: n.id, type: n.type.value, name: n.name,
      category: cat ? cat.category : null, layer: cat ? cat.lane : null,
      description: n.description || '',
      position: { x: 200, y: 200 }, colors: { primary: null, secondary: null, gradient: 'none' }, runtime: null,
    };
  });
  const edges = proposal.edges.map((e, i) => {
    const id = `ie${i + 1}`;
    const p = e.properties;
    prov.edges[id] = { confirmed: false, proposalEdge: e.id, sourceId: e.sourceId, ...(e.page ? { page: e.page } : {}), evidence: e.evidence,
      properties: Object.fromEntries(EVIDENCE_ONLY_FIELDS.map((f) => [f, { status: p[f].status, evidence: p[f].evidence, verification: p[f].verification }])) };
    return {
      id, source: e.source, target: e.target, protocol: p.protocol.value, label: e.label || null,
      communicationType: p.communicationType.value, authentication: p.authentication.value,
      payload: null, encryption: p.encryption.value, direction: null, latency: null, volume: null,
      dataClassification: { pii: p.pii.value, financial: p.financial.value },
      note: '', runtime: null,
    };
  });
  return { name: title, industry: industry || 'Imported', generatedBy: 'Archway', schemaVersion: 3, layout: 'layer', nodes, edges, story: [], provenance: prov };
}

// =============================================================================================
// Unknown values in Archway JSON, and the round trip through the page.
//
// The page's own loader fills missing values with defaults (OAuth 2.0, TLS 1.3, REST, JSON,
// "no PII"). Until the model itself can hold "unknown", the page shows a placeholder and keeps
// a list of which fields are really unknown. These helpers are that bookkeeping, kept pure so
// they can be tested without a browser.
// =============================================================================================

export const UNKNOWN_LABEL = 'Unknown';

/** Edge fields that can be unknown, as [exportKey, viewKey, viewPlaceholder]. */
export const EDGE_FIELDS = [
  ['protocol', 'protocol', UNKNOWN_LABEL],
  ['communicationType', 'mode', 'sync'],       // the canvas needs a line style to draw; this is a placeholder, not a claim
  ['authentication', 'auth', UNKNOWN_LABEL],
  ['encryption', 'enc', UNKNOWN_LABEL],
  ['payload', 'payload', '—'],
  ['direction', 'dir', 'Request / Response'],
  ['latency', 'latency', '—'],
  ['volume', 'volume', '—'],
];
export const CLASSIFICATION_FIELDS = [['pii', 'pii'], ['financial', 'fin']];

const isMissing = (v) => v === null || v === undefined || v === '';

/**
 * Which fields of an Archway JSON object are unknown: null, or not there at all.
 * Returns { nodes: { id: ['type'] }, edges: { id: ['authentication', 'pii', ...] } }.
 */
export function unknownPlan(obj) {
  const plan = { nodes: {}, edges: {} };
  for (const n of obj?.nodes || []) if (isMissing(n.type)) plan.nodes[n.id] = ['type'];
  for (const e of obj?.edges || []) {
    const u = EDGE_FIELDS.map(([k]) => k).filter((k) => isMissing(e[k]));
    for (const [k] of CLASSIFICATION_FIELDS) if (typeof e.dataClassification?.[k] !== 'boolean') u.push(k);
    if (u.length) plan.edges[e.id] = u;
  }
  return plan;
}

/** Put the unknowns back into what the page's serializer wrote. `plan` is keyed by current ids. */
export function canonicalize(viewObj, plan, provenance = null) {
  const out = JSON.parse(JSON.stringify(viewObj));
  for (const n of out.nodes || []) if (plan.nodes?.[n.id]?.includes('type')) { n.type = null; n.category = null; n.layer = null; }
  for (const e of out.edges || []) {
    const u = plan.edges?.[e.id] || [];
    for (const [k] of EDGE_FIELDS) if (u.includes(k)) e[k] = null;
    e.dataClassification = e.dataClassification || {};
    for (const [k] of CLASSIFICATION_FIELDS) if (u.includes(k)) e.dataClassification[k] = null;
  }
  if (provenance) out.provenance = provenance; else delete out.provenance;
  return out;
}

/** Counts of unknown properties, for the "evidence gaps" summary. Not a score. */
export function evidenceGaps(plan) {
  const counts = {};
  for (const fields of Object.values(plan.edges || {})) for (const f of fields) counts[f] = (counts[f] || 0) + 1;
  const untyped = Object.keys(plan.nodes || {}).length;
  const security = ['protocol', 'authentication', 'encryption', 'pii', 'financial'].reduce((a, f) => a + (counts[f] || 0), 0);
  return { byField: counts, untypedNodes: untyped, connectionsWithGaps: Object.keys(plan.edges || {}).length, securityGaps: security };
}

// =============================================================================================
// Temporary transaction adapter: snapshot, apply, restore.
//
// This is a stand-in with the smallest possible surface, so the shared transaction engine can
// replace it without the import code changing. It owns no model and keeps one snapshot.
//
//   read()            -> the current architecture as a string
//   write(text)       -> load an architecture; may throw
//   revisionOf(text)  -> a revision id for an architecture
// =============================================================================================

export function createTransactions({ read, write, revisionOf = contentHash }) {
  let undo = null;
  const revision = () => revisionOf(read());
  return {
    revision,
    /** Apply a proposal. `build(proposal)` returns the architecture text to load. */
    apply(proposal, build) {
      const before = read();
      const errors = checkProposal(proposal);
      if (errors.length) return { ok: false, code: 'invalid_proposal', error: errors[0] };
      if (proposal.status !== 'proposed') return { ok: false, code: 'not_open', error: `This proposal was already ${proposal.status}.` };
      if (!proposal.base?.revision) return { ok: false, code: 'no_base', error: 'This proposal does not say which architecture it was made against.' };
      if (proposal.base.revision !== revisionOf(before)) {
        return { ok: false, code: 'stale_proposal', error: 'The architecture changed after this proposal was made. Run the import again.' };
      }
      let next;
      try { next = build(proposal); } catch (err) { return { ok: false, code: 'invalid_proposal', error: String(err?.message || err) }; }
      try { write(next); } catch (err) {
        // Put the original back. If even that fails, say so rather than pretend.
        try { write(before); } catch { return { ok: false, code: 'restore_failed', error: 'The import failed and the previous architecture could not be restored. Reload the page.' }; }
        return { ok: false, code: 'apply_failed', error: `The import could not be applied and nothing was changed: ${String(err?.message || err)}` };
      }
      undo = { text: before, proposalId: proposal.id };
      return { ok: true, revision: revision(), previousRevision: proposal.base.revision };
    },
    /** Rejecting touches nothing. It exists so callers have one place to record the decision. */
    reject(proposal) { return { ok: true, revision: revision(), proposalId: proposal?.id ?? null }; },
    canRestore: () => Boolean(undo),
    /** Put back the architecture that was on the canvas before the last accepted import. */
    restore() {
      if (!undo) return { ok: false, code: 'nothing_to_restore', error: 'There is no import to undo.' };
      const { text } = undo;
      write(text);
      undo = null;
      return { ok: true, revision: revision() };
    },
  };
}
