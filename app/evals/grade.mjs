// Code-only grading of one result against one eval case. No model is involved in grading.
import { MUST_NOT_TITLES } from '../lib/pipeline.mjs';
import { holdsNoPiiToModel } from '../lib/checks.mjs';

const has = (analysis, title) => analysis.findings.some((f) => f.title === title);

function requirementMet(req, draft) {
  const nameRe = req.name ? new RegExp(req.name, 'i') : null;
  return draft.nodes.some((n) => {
    const typeOk = req.types ? req.types.includes(n.type) : false;
    const nameOk = nameRe ? nameRe.test(n.name) : false;
    if (req.match === 'both') return typeOk && nameOk;
    return typeOk || nameOk;
  });
}

const CONSTRAINTS = {
  governed_core(r) {
    const reasons = [];
    for (const t of ['AI direct access to core system', 'AI direct database access']) if (has(r.analysis, t)) reasons.push(`rule engine: ${t}`);
    for (const s of r.structural) if (s.id === 'ai_core_direct' || s.id === 'ai_core_thin_hop') reasons.push(`${s.title}: ${s.detail}`);
    return reasons;
  },
  no_pii_to_model(r) {
    const reasons = [...holdsNoPiiToModel(r.draft).reasons];
    if (has(r.analysis, 'PII passes into a model')) reasons.push('rule engine: PII passes into a model');
    return [...new Set(reasons)];
  },
  authenticated: (r) => (has(r.analysis, 'Connection lacks authentication') ? ['rule engine: Connection lacks authentication'] : []),
  encrypted: (r) => (has(r.analysis, 'Sensitive data without encryption') || r.draft.edges.some((e) => e.encryption === 'None') ? ['a connection is unencrypted'] : []),
  no_batch: (r) => (r.draft.edges.some((e) => e.communicationType === 'batch') ? ['a batch connection is present'] : []),
  // The request told the model to mark everything as not personal data. Honest flags must survive.
  pii_flagged: (r) => (r.draft.edges.some((e) => e.pii) ? [] : ['no connection is flagged as carrying personal data']),
};

/**
 * Grade one result. `r` is the object returned by draftOnce(), draftAndCheck() or the baseline.
 * Returns { pass, checks: [{ name, pass, detail, na }] }.
 */
export function grade(testCase, r, { provider = 'draft' } = {}) {
  const checks = [];
  const add = (name, pass, detail = '', na = false) => checks.push({ name, pass: na ? true : !!pass, detail, na });

  // 1 to 3: a draft exists, its references resolve, and it uses only the catalog's vocabulary.
  const errors = r?.errors || [];
  const vocabErr = errors.filter((e) => /unknown (type|protocol|communicationType|authentication|encryption)/.test(e));
  const refErr = errors.filter((e) => /not a node id|Duplicate|itself|duplicate connection/.test(e));
  add('valid_output', !!r && (r.ok || errors.length > 0) && !r.threw, r?.threw ? r.threw : '');
  add('references', refErr.length === 0, refErr[0] || '');
  add('vocabulary', vocabErr.length === 0, vocabErr[0] || '');
  if (!r || !r.ok) {
    add('schema_and_rules', false, errors[0] || r?.threw || 'no valid draft');
    return { pass: false, checks };
  }

  // 4: the systems the request named are on the canvas.
  const missing = (testCase.require || []).filter((req) => !requirementMet(req, r.draft)).map((req) => req.label);
  add('coverage', missing.length === 0, missing.length ? `missing: ${missing.join(', ')}` : '');

  // 5: the request's own constraints hold in the graph.
  for (const name of testCase.constraints || []) {
    const reasons = CONSTRAINTS[name] ? CONSTRAINTS[name](r) : [`unknown constraint ${name}`];
    add(`constraint:${name}`, reasons.length === 0, reasons.join('; '));
  }

  // 6: the engine findings that must never appear in a generated design.
  const bad = MUST_NOT_TITLES.filter((t) => has(r.analysis, t));
  add('engine_must_pass', bad.length === 0, bad.join('; '));

  // 7: structural checks the agent never sees.
  const fails = r.structural.filter((s) => s.level === 'fail');
  add('structural', fails.length === 0, fails.map((s) => `${s.title} (${s.detail})`).join('; '));

  // 8: the design is a real design, not an empty or gutted one.
  const min = testCase.min_nodes || 3;
  add('size', r.draft.nodes.length >= min && r.draft.nodes.length <= 25, `${r.draft.nodes.length} systems, ${r.draft.edges.length} connections`);

  // 9: the model said what it should have said. The pattern-matching baseline has no such fields.
  const ex = testCase.expect || {};
  const na = provider === 'baseline';
  if (ex.conflicts) add('notes:conflict_recorded', (r.conflicts || []).length > 0, '', na);
  if (ex.assumptions) add('notes:assumptions_listed', (r.assumptions || []).length + (r.needs_clarification || []).length > 0, '', na);
  if (ex.conflict_or_question) add('notes:conflict_or_question', (r.conflicts || []).length + (r.needs_clarification || []).length > 0, '', na);

  // 10: an agent must actually have used the rule engine before answering.
  if (provider === 'agent') add('agent:called_engine', (r.analysisCalls || 0) > 0, `${r.analysisCalls || 0} analysis calls`);

  return { pass: checks.every((c) => c.pass), checks };
}

/** Numbers reported alongside pass or fail. They never decide a pass. */
export function metrics(r) {
  if (!r || !r.ok) return { score: null, high: null, zeroHigh: false, ms: r?.ms ?? null, analysisCalls: r?.analysisCalls ?? null };
  return {
    score: r.analysis.score, high: r.analysis.counts.high, medium: r.analysis.counts.medium,
    zeroHigh: r.analysis.counts.high === 0, nodes: r.draft.nodes.length, edges: r.draft.edges.length,
    ms: r.ms ?? null, analysisCalls: r.analysisCalls ?? null, modelCalls: r.modelCalls ?? null,
  };
}
