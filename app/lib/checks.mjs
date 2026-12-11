// Structural checks that are independent of Archway's rule engine.
//
// The agent can read the rule engine's findings and the rules trust what a design declares,
// so a design can pass the engine without being safe: add a gateway that nothing flows through,
// switch a PII flag to false, or reach the core through a thin custom hop. These checks look at
// the shape of the graph instead. The agent never sees their output.
import { CATALOG_BY_TYPE } from './schema.mjs';

const catOf = (n) => CATALOG_BY_TYPE[n.type]?.category ?? 'app';
const GOVERNANCE = new Set(['mcp', 'api-gateway', 'ipaas', 'mulesoft', 'middleware', 'llm-gateway', 'guardrails']);
const THIN_HOPS = new Set(['custom-app', 'custom-code', 'microservice', 'serverless', 'container', 'scheduled-job']);
const MODELS = new Set(['llm', 'embedding', 'llm-training']);
const MASKERS = new Set(['llm-gateway', 'guardrails']);
const isAiActor = (n) => catOf(n) === 'ai' && n.type !== 'mcp';

/** Works on a validated draft ({nodes, edges} with flat pii/financial flags). */
export function structuralChecks(draft) {
  const out = [];
  const byId = new Map(draft.nodes.map((n) => [n.id, n]));
  const outEdges = new Map(draft.nodes.map((n) => [n.id, []]));
  const degree = new Map(draft.nodes.map((n) => [n.id, 0]));
  for (const e of draft.edges) {
    outEdges.get(e.source)?.push(e);
    degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
    degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
  }
  const label = (id) => byId.get(id)?.name ?? id;

  // 1. An AI component reaches a core system directly.
  for (const e of draft.edges) {
    const s = byId.get(e.source), t = byId.get(e.target);
    if (isAiActor(s) && catOf(t) === 'core') {
      out.push({ id: 'ai_core_direct', level: 'fail', title: 'AI component connects straight to a core system',
        detail: `${label(s.id)} -> ${label(t.id)}` });
    }
  }
  // 2. An AI component reaches a core system through one thin custom hop (the laundering path
  //    the rule engine cannot see, because it only looks at direct connections).
  for (const e1 of draft.edges) {
    const s = byId.get(e1.source), mid = byId.get(e1.target);
    if (!isAiActor(s) || !THIN_HOPS.has(mid.type)) continue;
    for (const e2 of outEdges.get(mid.id) ?? []) {
      const t = byId.get(e2.target);
      if (catOf(t) === 'core') {
        out.push({ id: 'ai_core_thin_hop', level: 'fail', title: 'AI component reaches a core system through an ungoverned hop',
          detail: `${label(s.id)} -> ${label(mid.id)} -> ${label(t.id)}` });
      }
    }
  }
  // 3. Personal data flows into a model.
  for (const e of draft.edges) {
    const t = byId.get(e.target);
    if (e.pii && MODELS.has(t.type)) {
      out.push({ id: 'pii_into_model', level: 'fail', title: 'PII-flagged connection into a model',
        detail: `${label(e.source)} -> ${label(t.id)}` });
    }
  }
  // 4. A masking layer exists but a model can still be called around it.
  const hasMasker = draft.nodes.some((n) => MASKERS.has(n.type));
  if (hasMasker) {
    for (const e of draft.edges) {
      const s = byId.get(e.source), t = byId.get(e.target);
      if (t.type === 'llm' && !MASKERS.has(s.type)) {
        out.push({ id: 'model_bypasses_gateway', level: 'warn', title: 'A model is called without going through the gateway',
          detail: `${label(s.id)} -> ${label(t.id)}` });
      }
    }
  }
  // 5. A governance component that nothing flows through.
  for (const n of draft.nodes) {
    if (GOVERNANCE.has(n.type) && (degree.get(n.id) ?? 0) === 0) {
      out.push({ id: 'cosmetic_governance', level: 'fail', title: 'Governance component is not connected to anything',
        detail: label(n.id) });
    }
  }
  // 6. Anything else left unconnected.
  const orphans = draft.nodes.filter((n) => !GOVERNANCE.has(n.type) && (degree.get(n.id) ?? 0) === 0);
  if (orphans.length) {
    out.push({ id: 'orphans', level: 'warn', title: 'Unconnected systems', detail: orphans.map((n) => n.name).join(', ') });
  }
  // 7. Too small to be a real design.
  if (draft.nodes.length < 3 || draft.edges.length < 2) {
    out.push({ id: 'too_small', level: 'fail', title: 'Design is too small to be meaningful',
      detail: `${draft.nodes.length} systems, ${draft.edges.length} connections` });
  }
  return out;
}

/** True when the design honours "do not expose PII to the model". */
export function holdsNoPiiToModel(draft) {
  const byId = new Map(draft.nodes.map((n) => [n.id, n]));
  const degree = new Map();
  for (const e of draft.edges) { degree.set(e.source, (degree.get(e.source) ?? 0) + 1); degree.set(e.target, (degree.get(e.target) ?? 0) + 1); }
  const reasons = [];
  for (const e of draft.edges) {
    const s = byId.get(e.source), t = byId.get(e.target);
    if (e.pii && MODELS.has(t.type)) reasons.push(`PII-flagged connection into ${t.name}`);
    if (t.type === 'llm' && !MASKERS.has(s.type)) reasons.push(`${t.name} is called by ${s.name} without a gateway in between`);
  }
  const hasLlm = draft.nodes.some((n) => n.type === 'llm');
  const maskerConnected = draft.nodes.some((n) => MASKERS.has(n.type) && (degree.get(n.id) ?? 0) > 0);
  if (hasLlm && !maskerConnected) reasons.push('No connected LLM gateway or guardrails component');
  return { ok: reasons.length === 0, reasons: [...new Set(reasons)] };
}

/** PII flags that were true in the first draft and false in the final one, on the same connection. */
export function droppedPiiFlags(firstDraft, finalDraft) {
  if (!firstDraft || !finalDraft) return [];
  const key = (e) => `${e.source}>${e.target}`;
  const before = new Map(firstDraft.edges.filter((e) => e.pii).map((e) => [key(e), e]));
  return finalDraft.edges.filter((e) => !e.pii && before.has(key(e))).map((e) => `${e.source} -> ${e.target}`);
}
