// Scoring for import extraction against a hand-labelled gold graph. Pure functions, no network.
//
//   gold: { components: ["Mobile App", ...],
//           relationships: [{ from, to, stated: { protocol: "REST", authentication: "OAuth 2.0", pii: true } }] }
//
// `stated` lists only what the source document really says. Any security or classification value
// a proposal carries that the gold does not list is counted as fabricated.
const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const SECURITY = ['protocol', 'authentication', 'encryption', 'pii', 'financial'];
const ratio = (a, b) => (b === 0 ? null : a / b);

export function scoreProposal(proposal, gold) {
  const goldNames = new Set(gold.components.map(norm));
  const gotNames = proposal.nodes.map((n) => norm(n.name));
  const truePositives = new Set(gotNames.filter((n) => goldNames.has(n))).size;
  const precision = ratio(gotNames.filter((n) => goldNames.has(n)).length, gotNames.length);
  const recall = ratio(truePositives, goldNames.size);

  const nameOf = Object.fromEntries(proposal.nodes.map((n) => [n.id, norm(n.name)]));
  const key = (from, to) => `${norm(from)}>${norm(to)}`;
  const goldEdges = new Map(gold.relationships.map((r) => [key(r.from, r.to), r]));
  const gotEdges = proposal.edges.map((e) => ({ k: `${nameOf[e.source]}>${nameOf[e.target]}`, e }));
  const matched = new Set(gotEdges.filter((x) => goldEdges.has(x.k)).map((x) => x.k)).size;
  const ep = ratio(gotEdges.filter((x) => goldEdges.has(x.k)).length, gotEdges.length);
  const er = ratio(matched, goldEdges.size);
  const f1 = ep === null || er === null ? null : (ep + er === 0 ? 0 : (2 * ep * er) / (ep + er));

  // A value counts as fabricated when the proposal carries it and the source does not state it.
  const fabricated = [];
  for (const { k, e } of gotEdges) {
    const stated = goldEdges.get(k)?.stated ?? {};
    for (const f of SECURITY) {
      const v = e.properties[f].value;
      if (v !== null && (stated[f] === undefined || stated[f] !== v)) fabricated.push({ connection: k, field: f, value: v });
    }
  }
  const invalid = proposal.edges.filter((e) => !(e.source in nameOf) || !(e.target in nameOf)).length;
  return { componentPrecision: precision, componentRecall: recall, relationshipPrecision: ep, relationshipRecall: er, relationshipF1: f1,
    fabricatedSecurity: fabricated.length, fabricated, invalidRelationships: invalid };
}

export const TARGETS = { componentPrecision: 0.95, componentRecall: 0.9, relationshipF1: 0.9, fabricatedSecurity: 0, invalidRelationships: 0 };
