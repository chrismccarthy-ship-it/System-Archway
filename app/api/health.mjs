import { send } from '../lib/http.mjs';
import { DRAFT_MODEL } from '../lib/generate.mjs';
import { AGENT_MODEL } from '../lib/agent.mjs';
import { limits, IMAGE_TYPES } from '../lib/import/media.mjs';
import { getProvider } from '../lib/import/providers.mjs';
import { importAccess } from './import/extract.mjs';

/** What the page needs to know before it offers AI import, including who the upload would go to. */
function importStatus() {
  const access = importAccess();
  const lim = limits();
  let provider = null, configured = false, model = null;
  try { const p = getProvider(); provider = p.name; configured = p.configured(); model = p.defaultModel(); } catch { /* unknown provider name */ }
  return {
    enabled: (access.passcode || access.open) && configured,
    locked: !access.passcode && !access.open,
    provider, model,
    imageTypes: IMAGE_TYPES, pdf: true,
    maxFileBytes: lim.maxFileBytes, maxPdfPages: lim.maxPdfPages,
  };
}

export default function handler(_req, res) {
  send(res, 200, {
    ok: true,
    ai: Boolean(process.env.OPENAI_API_KEY),
    passcodeRequired: Boolean(process.env.APP_PASSCODE),
    models: { draft: DRAFT_MODEL(), agent: AGENT_MODEL() },
    tracing: process.env.ARCHWAY_TRACING === '1',
    import: importStatus(),
  });
}
