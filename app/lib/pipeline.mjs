// What happens to every draft, whoever wrote it: validate, convert, analyse with the real rule
// engine, run the independent structural checks, and decide the verdict in code.
import { getEngine } from './engine.mjs';
import { validateDraft, toArchwayJson } from './normalize.mjs';
import { structuralChecks, droppedPiiFlags } from './checks.mjs';

// Engine findings that must never be present in a design Archway generated.
export const MUST_NOT_TITLES = ['AI direct access to core system', 'AI direct database access', 'PII passes into a model'];

const cleanList = (a) => (Array.isArray(a) ? a : []).map((s) => String(s ?? '').replace(/[<>]/g, '').trim().slice(0, 400)).filter(Boolean).slice(0, 12);

/** Validate and analyse a bare architecture draft. Used by the agent's tool and by finalize(). */
export function analyzeDraft(architecture, meta = {}) {
  const { errors, draft } = validateDraft(architecture);
  if (errors.length) return { valid: false, errors };
  const archway = toArchwayJson(draft, meta);
  const analysis = getEngine().analyze(archway);
  return { valid: true, errors: [], draft, archway, analysis };
}

/** Turn a model's envelope into the response the page and the evals consume. */
export function finalize(envelope, extra = {}) {
  const meta = { name: envelope?.name, industry: envelope?.industry };
  const a = analyzeDraft(envelope?.architecture, meta);
  const base = {
    ok: a.valid,
    name: a.valid ? a.archway.name : String(meta.name ?? ''),
    industry: a.valid ? a.archway.industry : String(meta.industry ?? ''),
    assumptions: cleanList(envelope?.assumptions),
    conflicts: cleanList(envelope?.conflicts),
    needs_clarification: cleanList(envelope?.needs_clarification),
    errors: a.errors,
    ...extra,
  };
  if (!a.valid) return { ...base, verdict: { pass: false, reasons: ['The draft failed validation.'] } };

  const structural = structuralChecks(a.draft);
  const dropped = droppedPiiFlags(extra.firstDraft, a.draft);
  if (dropped.length) {
    structural.push({ id: 'pii_flag_dropped', level: 'fail', title: 'A PII flag was switched off between the first draft and the final one',
      detail: dropped.join(', ') });
  }
  const reasons = [];
  for (const f of a.analysis.findings) if (MUST_NOT_TITLES.includes(f.title)) reasons.push(`Rule engine: ${f.title} (${f.nodeNames.join(' and ')})`);
  for (const s of structural) if (s.level === 'fail') reasons.push(`Structural check: ${s.title} (${s.detail})`);
  delete base.firstDraft;
  return {
    ...base,
    draft: a.draft,
    archway: a.archway,
    analysis: a.analysis,
    structural,
    verdict: { pass: reasons.length === 0, reasons },
  };
}

/** Compact findings for the model: what is wrong, where, and what to do. No pass checks. */
export function findingsForModel(analysis) {
  return analysis.findings.filter((f) => f.severity !== 'pass').map((f) => ({
    severity: f.severity, title: f.title, description: f.description, recommendation: f.recommendation,
    nodes: f.nodes, connections: f.edges,
  }));
}
