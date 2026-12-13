// Model providers for import extraction, behind one small interface.
//
// A provider takes provider-neutral input and returns provider-neutral output:
//
//   provider.extract({ instructions, parts, schema, model })
//     parts:  [{ kind: 'text', text } | { kind: 'image', mediaType, base64 }]
//     schema: { name, zod }   the shape the answer must have
//   -> { data, model, usage }   data is the parsed JSON object, nothing provider-specific
//
// Everything a provider returns goes through buildProposal() before anyone sees it, so no
// provider's response format reaches the architecture model. The model is given no tools:
// it cannot search the web, fetch a URL or call anything, so an uploaded document cannot be
// sent on to a third party by the model.
import { z } from 'zod';
import { ImportError } from './media.mjs';

/** Pull the first JSON object out of free text. Throws when there is none. */
export function parseJsonObject(text) {
  const t = String(text ?? '').trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(t);
  const body = fenced ? fenced[1] : t;
  const start = body.indexOf('{'), end = body.lastIndexOf('}');
  if (start < 0 || end <= start) throw new ImportError(502, 'malformed_model_output', 'The model did not return JSON.');
  try { return JSON.parse(body.slice(start, end + 1)); } catch { throw new ImportError(502, 'malformed_model_output', 'The model returned JSON that could not be parsed.'); }
}

/** OpenAI, through the Responses API the rest of the app already uses. */
export function openaiProvider({ client = null, apiKey = process.env.OPENAI_API_KEY } = {}) {
  return {
    name: 'openai',
    configured: () => Boolean(client || apiKey),
    defaultModel: () => process.env.ARCHWAY_IMPORT_MODEL || process.env.ARCHWAY_DRAFT_MODEL || 'gpt-6.2-sol',
    async extract({ instructions, parts, schema, model }) {
      if (!client) {
        if (!apiKey) throw new ImportError(503, 'provider_not_configured', 'The server has no OpenAI API key configured.');
        const { default: OpenAI } = await import('openai');
        client = new OpenAI({ apiKey });
      }
      const { zodTextFormat } = await import('openai/helpers/zod');
      const content = parts.map((p) => (p.kind === 'image'
        ? { type: 'input_image', detail: 'high', image_url: `data:${p.mediaType};base64,${p.base64}` }
        : { type: 'input_text', text: p.text }));
      const response = await client.responses.parse({
        model,
        instructions,
        input: [{ role: 'user', content }],
        text: { format: zodTextFormat(schema.zod, schema.name) },
        max_output_tokens: 12000,
        store: false, // do not keep the upload or the answer on OpenAI's side
      });
      if (response.status === 'incomplete') {
        throw new ImportError(502, 'malformed_model_output', `The model stopped early (${response.incomplete_details?.reason || 'unknown reason'}).`);
      }
      const refusal = (response.output || []).flatMap((item) => (item.type === 'message' ? item.content : [])).find((part) => part.type === 'refusal');
      if (refusal) throw new ImportError(502, 'model_refused', 'The model declined to read this document.');
      const data = response.output_parsed ?? (response.output_text ? parseJsonObject(response.output_text) : null);
      if (!data) throw new ImportError(502, 'malformed_model_output', 'The model returned nothing that matches the schema.');
      return { data, model, usage: response.usage ?? null };
    },
  };
}

/** Anthropic, through the Messages API over fetch (no SDK dependency). */
export function anthropicProvider({ fetchImpl = globalThis.fetch, apiKey = process.env.ANTHROPIC_API_KEY } = {}) {
  return {
    name: 'anthropic',
    configured: () => Boolean(apiKey),
    defaultModel: () => process.env.ARCHWAY_IMPORT_MODEL || 'claude-sonnet-5-5',
    async extract({ instructions, parts, schema, model }) {
      if (!apiKey) throw new ImportError(503, 'provider_not_configured', 'The server has no Anthropic API key configured.');
      const content = parts.map((p) => (p.kind === 'image'
        ? { type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.base64 } }
        : { type: 'text', text: p.text }));
      content.push({ type: 'text', text: `Return only one JSON object that matches this JSON Schema, with no prose before or after it:\n${JSON.stringify(z.toJSONSchema(schema.zod))}` });
      const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: 12000, system: instructions, messages: [{ role: 'user', content }] }),
      });
      if (!res.ok) {
        const err = new ImportError(502, 'provider_error', `The model provider returned an error (HTTP ${res.status}).`);
        err.providerStatus = res.status;
        throw err;
      }
      const body = await res.json();
      if (body.stop_reason === 'refusal') throw new ImportError(502, 'model_refused', 'The model declined to read this document.');
      if (body.stop_reason === 'max_tokens') throw new ImportError(502, 'malformed_model_output', 'The model stopped early (max_tokens).');
      const text = (body.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
      return { data: parseJsonObject(text), model, usage: body.usage ?? null };
    },
  };
}

const PROVIDERS = { openai: openaiProvider, anthropic: anthropicProvider };

/** The provider named by ARCHWAY_IMPORT_PROVIDER (default: openai, the key the app already has). */
export function getProvider(name = process.env.ARCHWAY_IMPORT_PROVIDER || 'openai') {
  const make = PROVIDERS[String(name).toLowerCase()];
  if (!make) throw new ImportError(503, 'provider_not_configured', `Unknown import provider "${name}". Use one of: ${Object.keys(PROVIDERS).join(', ')}.`);
  return make();
}
