// Strict validation in front of Archway's importer, and conversion to Archway's export format.
//
// Archway's own deserialize() accepts almost anything: connections to systems that do not exist,
// duplicate ids, a PII flag in the wrong place. Any of those can score 100 with no findings.
// Nothing reaches the rule engine or the canvas without passing validateDraft() first.
import { getEngine } from './engine.mjs';
import { CATALOG_BY_TYPE, PROTOCOLS, MODES, AUTH, ENCRYPTION } from './schema.mjs';

export const MAX_NODES = 40;
export const MAX_EDGES = 90;

const slug = (s) => String(s ?? '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
// Model-written text is shown in the page. Remove anything that could be read as markup.
const clean = (s, max = 160) => String(s ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Returns { errors: string[], draft } where draft has ids made safe. Empty errors means valid. */
export function validateDraft(input) {
  const errors = [];
  const nodesIn = Array.isArray(input?.nodes) ? input.nodes : null;
  const edgesIn = Array.isArray(input?.edges) ? input.edges : null;
  if (!nodesIn || !edgesIn) return { errors: ['The architecture must have a "nodes" array and an "edges" array.'], draft: null };
  if (nodesIn.length === 0) errors.push('The architecture has no nodes.');
  if (nodesIn.length > MAX_NODES) errors.push(`Too many nodes (${nodesIn.length}). Keep it to ${MAX_NODES} or fewer.`);
  if (edgesIn.length > MAX_EDGES) errors.push(`Too many edges (${edgesIn.length}). Keep it to ${MAX_EDGES} or fewer.`);

  const idMap = new Map();
  const seen = new Set();
  const nodes = [];
  nodesIn.forEach((n, i) => {
    const id = slug(n?.id);
    if (!id) { errors.push(`Node ${i + 1} has no usable id.`); return; }
    if (seen.has(id)) { errors.push(`Duplicate node id "${id}". Every node needs a unique id.`); return; }
    if (!CATALOG_BY_TYPE[n.type]) { errors.push(`Node "${id}" has unknown type "${n.type}". Use a type key from the catalog; use "custom-app" for an unfamiliar system.`); return; }
    seen.add(id);
    idMap.set(String(n.id), id);
    nodes.push({ id, type: n.type, name: clean(n.name, 60) || CATALOG_BY_TYPE[n.type].name, description: clean(n.description, 200) });
  });

  const edgeKeys = new Set();
  const edges = [];
  edgesIn.forEach((e, i) => {
    const s = idMap.get(String(e?.source)) ?? slug(e?.source);
    const t = idMap.get(String(e?.target)) ?? slug(e?.target);
    const where = `Edge ${i + 1} (${e?.source} -> ${e?.target})`;
    if (!seen.has(s)) { errors.push(`${where}: source "${e?.source}" is not a node id.`); return; }
    if (!seen.has(t)) { errors.push(`${where}: target "${e?.target}" is not a node id.`); return; }
    if (s === t) { errors.push(`${where}: a node cannot connect to itself.`); return; }
    if (!PROTOCOLS.includes(e.protocol)) { errors.push(`${where}: unknown protocol "${e.protocol}".`); return; }
    if (!MODES.includes(e.communicationType)) { errors.push(`${where}: unknown communicationType "${e.communicationType}".`); return; }
    if (!AUTH.includes(e.authentication)) { errors.push(`${where}: unknown authentication "${e.authentication}".`); return; }
    if (!ENCRYPTION.includes(e.encryption)) { errors.push(`${where}: unknown encryption "${e.encryption}".`); return; }
    if (typeof e.pii !== 'boolean' || typeof e.financial !== 'boolean') { errors.push(`${where}: "pii" and "financial" must be true or false.`); return; }
    if ((e.protocol === 'Human') !== (e.communicationType === 'human')) { errors.push(`${where}: protocol "Human" and communicationType "human" must be used together.`); return; }
    if ((e.protocol === 'Zero-Copy') !== (e.communicationType === 'virtual')) { errors.push(`${where}: protocol "Zero-Copy" and communicationType "virtual" must be used together.`); return; }
    const key = `${s}>${t}>${e.protocol}`;
    if (edgeKeys.has(key)) { errors.push(`${where}: duplicate connection with the same protocol.`); return; }
    edgeKeys.add(key);
    edges.push({ source: s, target: t, label: clean(e.label, 60), protocol: e.protocol, communicationType: e.communicationType,
      authentication: e.authentication, encryption: e.encryption, pii: e.pii, financial: e.financial });
  });

  return { errors, draft: errors.length ? null : { nodes, edges } };
}

/** Convert a validated draft to Archway's export format (schemaVersion 3), with real positions. */
export function toArchwayJson(draft, { name = 'Untitled architecture', industry = 'Financial Services' } = {}) {
  const obj = {
    name: clean(name, 80) || 'Untitled architecture',
    industry: clean(industry, 40) || 'Financial Services',
    generatedBy: 'Archway', schemaVersion: 3, layout: 'layer',
    nodes: draft.nodes.map((n) => {
      const cat = CATALOG_BY_TYPE[n.type];
      return {
        id: n.id, type: n.type, name: n.name,
        // Category and lane always come from the catalog. The rules read the category,
        // so letting a draft declare its own would let it relabel its way past a rule.
        category: cat.category, layer: cat.lane,
        description: n.description || cat.description,
        position: { x: 200, y: 200 },
        colors: { primary: null, secondary: null, gradient: 'none' },
        runtime: null,
      };
    }),
    edges: draft.edges.map((e, i) => ({
      id: `ae${i + 1}`, source: e.source, target: e.target, protocol: e.protocol,
      label: e.label || null, communicationType: e.communicationType,
      authentication: e.authentication,
      payload: e.protocol === 'Human' ? '—' : 'JSON',
      encryption: e.encryption, direction: 'Request / Response', latency: '—', volume: '—',
      dataClassification: { pii: e.pii, financial: e.financial },
      note: '', runtime: null,
    })),
    story: [],
  };
  const pos = getEngine().layout(obj, 'layer');
  obj.nodes.forEach((n) => { if (pos[n.id]) n.position = { x: Math.round(pos[n.id].x), y: Math.round(pos[n.id].y) }; });
  return obj;
}

/** Reduce Archway export JSON (for example a template) back to the draft shape. */
export function fromArchwayJson(obj) {
  return {
    nodes: obj.nodes.map((n) => ({ id: n.id, type: n.type, name: n.name, description: n.description || '' })),
    edges: obj.edges.map((e) => ({
      source: e.source, target: e.target, label: e.label || '', protocol: e.protocol,
      communicationType: e.communicationType, authentication: e.authentication, encryption: e.encryption,
      pii: !!e.dataClassification?.pii, financial: !!e.dataClassification?.financial,
    })),
  };
}
