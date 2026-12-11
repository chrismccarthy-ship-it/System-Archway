// One-shot generation: a single Responses API call with a strict JSON schema.
import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { DraftEnvelope } from './schema.mjs';
import { BASE_INSTRUCTIONS } from './prompts.mjs';
import { finalize } from './pipeline.mjs';

export const DRAFT_MODEL = () => process.env.ARCHWAY_DRAFT_MODEL || 'gpt-6.2-sol';

let sharedClient = null;
function defaultClient() {
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is not set on the server.');
  if (!sharedClient) sharedClient = new OpenAI();
  return sharedClient;
}

/** Ask the model for one draft. Returns the parsed envelope or throws with a readable reason. */
export async function requestDraft(request, { client = defaultClient(), model = DRAFT_MODEL(), repair = null } = {}) {
  const input = repair
    ? `${request}\n\nYour previous draft was rejected by the validator. Fix every error and return the full architecture again.\nErrors:\n- ${repair.join('\n- ')}`
    : request;
  const body = {
    model,
    instructions: BASE_INSTRUCTIONS,
    input,
    text: { format: zodTextFormat(DraftEnvelope, 'archway_draft') },
    max_output_tokens: 8000,
    store: false, // do not keep the request or response on OpenAI's side
  };
  if (process.env.ARCHWAY_REASONING_EFFORT) body.reasoning = { effort: process.env.ARCHWAY_REASONING_EFFORT };
  const response = await client.responses.parse(body);

  if (response.status === 'incomplete') {
    throw new Error(`The model stopped early (${response.incomplete_details?.reason || 'unknown reason'}).`);
  }
  const refusal = (response.output || [])
    .flatMap((item) => (item.type === 'message' ? item.content : []))
    .find((part) => part.type === 'refusal');
  if (refusal) throw new Error(`The model declined the request: ${refusal.refusal}`);
  if (!response.output_parsed) throw new Error('The model returned nothing that matches the schema.');
  return { envelope: response.output_parsed, usage: response.usage ?? null };
}

/**
 * One-shot draft, validated and analysed. `retries` is how many times an invalid draft is sent
 * back with its validation errors. The evals use 0 so the one-shot number is a true one-shot.
 */
export async function draftOnce(request, { client, model = DRAFT_MODEL(), retries = Number(process.env.ARCHWAY_DRAFT_RETRIES ?? 1) } = {}) {
  const started = Date.now();
  let calls = 0;
  let { envelope, usage } = await requestDraft(request, { client, model });
  calls += 1;
  let result = finalize(envelope);
  while (!result.ok && calls <= retries) {
    ({ envelope, usage } = await requestDraft(request, { client, model, repair: result.errors }));
    calls += 1;
    result = finalize(envelope);
  }
  return { mode: 'draft', model, modelCalls: calls, ms: Date.now() - started, usage, ...result };
}
