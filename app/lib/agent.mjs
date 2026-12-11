// Draft and check: an Agents SDK agent that calls Archway's rule engine on its own draft and
// repairs it. The code, not the model, decides when the result is acceptable.
import { Agent, run, tool, setTracingDisabled, MaxTurnsExceededError } from '@openai/agents';
import { z } from 'zod';
import { ArchitectureDraft, DraftEnvelope } from './schema.mjs';
import { AGENT_INSTRUCTIONS } from './prompts.mjs';
import { analyzeDraft, finalize, findingsForModel } from './pipeline.mjs';

export const AGENT_MODEL = () => process.env.ARCHWAY_AGENT_MODEL || 'gpt-6.2-sol';
export const MAX_TURNS = 6; // one turn is one model call, so this allows five analysis rounds

// Agents SDK traces upload prompts and tool inputs and outputs to OpenAI by default.
// For a tool whose point is keeping sensitive data away from the model, that is off unless asked for.
setTracingDisabled(process.env.ARCHWAY_TRACING !== '1');

const runAnalysisTool = tool({
  name: 'run_analysis',
  description: "Validate a draft architecture and run Archway's rule engine on it. Returns validation errors, or the engine's findings with severity, cause and recommendation.",
  parameters: z.object({ architecture: ArchitectureDraft }),
  // Without this the model only sees a generic error string and has nothing to correct.
  errorFunction: (_ctx, error) => `run_analysis could not read the draft: ${error?.message || error}. Send the full architecture again with every required field.`,
  execute: async ({ architecture }, runContext) => {
    const ctx = runContext.context;
    const a = analyzeDraft(architecture, ctx.meta);
    const round = { n: ctx.rounds.length + 1, valid: a.valid };
    if (!a.valid) {
      Object.assign(round, { errors: a.errors.slice(0, 8) });
      ctx.rounds.push(round);
      ctx.emit?.({ type: 'round', ...round });
      return { valid: false, errors: a.errors };
    }
    const findings = findingsForModel(a.analysis);
    Object.assign(round, {
      score: a.analysis.score, high: a.analysis.counts.high, medium: a.analysis.counts.medium, low: a.analysis.counts.low,
      titles: findings.map((f) => `${f.severity}: ${f.title}`),
      nodes: a.draft.nodes.length, edges: a.draft.edges.length,
    });
    ctx.rounds.push(round);
    if (!ctx.firstDraft) ctx.firstDraft = a.draft;
    // Remember the best valid draft in case the run hits the turn cap.
    if (!ctx.best || a.analysis.counts.high < ctx.best.high || (a.analysis.counts.high === ctx.best.high && a.analysis.score > ctx.best.score)) {
      ctx.best = { draft: a.draft, high: a.analysis.counts.high, score: a.analysis.score };
    }
    ctx.emit?.({ type: 'round', ...round });
    return { valid: true, score: a.analysis.score, high: a.analysis.counts.high, medium: a.analysis.counts.medium, findings };
  },
});

export function buildAgent({ model = AGENT_MODEL() } = {}) {
  return new Agent({
    name: 'Archway architect',
    instructions: AGENT_INSTRUCTIONS,
    model,
    tools: [runAnalysisTool],
    outputType: DraftEnvelope,
  });
}

/**
 * Run the draft-and-check loop. `emit` receives a progress event after every analysis round.
 * `model` may be a model name or a model object (the tests pass the SDK's scripted model).
 */
export async function draftAndCheck(request, { model = AGENT_MODEL(), emit = null, maxTurns = MAX_TURNS } = {}) {
  const started = Date.now();
  const ctx = { emit, rounds: [], firstDraft: null, best: null, meta: {} };
  const agent = buildAgent({ model });
  const notes = [];
  let envelope = null;
  try {
    const result = await run(agent, request, { context: ctx, maxTurns });
    envelope = result.finalOutput;
  } catch (err) {
    if (!(err instanceof MaxTurnsExceededError)) throw err;
    notes.push(`The agent used all ${maxTurns} turns without finishing. Showing its best checked draft.`);
  }

  let result = envelope ? finalize(envelope, { firstDraft: ctx.firstDraft }) : null;
  // If the final answer is missing or invalid, fall back to the best draft the engine actually checked.
  if ((!result || !result.ok) && ctx.best) {
    if (result && !result.ok) notes.push('The final answer failed validation. Showing the best checked draft instead.');
    result = finalize({
      name: envelope?.name || 'Draft architecture', industry: envelope?.industry || 'Financial Services',
      architecture: ctx.best.draft,
      assumptions: envelope?.assumptions, conflicts: envelope?.conflicts, needs_clarification: envelope?.needs_clarification,
    }, { firstDraft: ctx.firstDraft });
  }
  if (!result) result = { ok: false, errors: ['The agent produced no usable draft.'], verdict: { pass: false, reasons: ['No usable draft.'] }, assumptions: [], conflicts: [], needs_clarification: [] };
  if (ctx.rounds.length === 0) notes.push('The agent answered without calling the rule engine. The server checked the result itself.');

  return {
    mode: 'agent', model: typeof model === 'string' ? model : 'scripted',
    rounds: ctx.rounds, analysisCalls: ctx.rounds.length, notes, ms: Date.now() - started,
    ...result,
  };
}
