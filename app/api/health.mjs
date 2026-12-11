import { send } from '../lib/http.mjs';
import { DRAFT_MODEL } from '../lib/generate.mjs';
import { AGENT_MODEL } from '../lib/agent.mjs';

export default function handler(_req, res) {
  send(res, 200, {
    ok: true,
    ai: Boolean(process.env.OPENAI_API_KEY),
    passcodeRequired: Boolean(process.env.APP_PASSCODE),
    models: { draft: DRAFT_MODEL(), agent: AGENT_MODEL() },
    tracing: process.env.ARCHWAY_TRACING === '1',
  });
}
