// POST /api/import/extract
//   { kind: "image", filename, mediaType, data: "<base64>", baseRevision }
//   { kind: "pdf", filename, mediaType, data: "<base64>", pages: [1], pageImages: [{ page, mediaType, data }], baseRevision }
// -> { ok: true, proposal }   an Import Proposal for a person to review. Nothing is applied.
//
// Access: this endpoint sends an uploaded document to a model provider and costs money, so it
// is closed unless the server has a passcode (APP_PASSCODE). ARCHWAY_IMPORT_ALLOW_OPEN=1 opens
// it without one and is meant for a developer's own machine only.
import { send, passcodeOk, rateLimited } from '../../lib/http.mjs';
import { ImportError, readLimitedJson } from '../../lib/import/media.mjs';
import { extractProposal } from '../../lib/import/extract.mjs';
import { getProvider } from '../../lib/import/providers.mjs';

async function defaultVocabulary() {
  // The one place the import code reads the catalog. When architecture-core lands, point this at it.
  const s = await import('../../lib/schema.mjs');
  return { types: s.TYPES, protocols: s.PROTOCOLS, modes: s.MODES, auth: s.AUTH, encryption: s.ENCRYPTION };
}
async function defaultReadPdf(...args) {
  const { readPdf } = await import('../../lib/import/pdf.mjs');
  return readPdf(...args);
}

export function importAccess() {
  const passcode = Boolean(process.env.APP_PASSCODE);
  return { passcode, open: !passcode && process.env.ARCHWAY_IMPORT_ALLOW_OPEN === '1' };
}

/** Build the handler. Tests pass a fake provider; production uses the configured one. */
export function createHandler({ provider = null, vocabulary = null, readPdf = defaultReadPdf } = {}) {
  return async function handler(req, res) {
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(res, 405, { ok: false, code: 'method_not_allowed', error: 'Use POST.' }); }
    const access = importAccess();
    if (!access.passcode && !access.open) {
      return send(res, 403, { ok: false, code: 'import_locked', error: 'AI import is switched off on this server until a passcode is set (APP_PASSCODE).' });
    }
    if (!passcodeOk(req)) return send(res, 401, { ok: false, code: 'passcode_required', error: 'Passcode required.' });
    if (rateLimited(req, { bucket: 'import', max: Number(process.env.ARCHWAY_IMPORT_RATE_MAX ?? 10) })) {
      return send(res, 429, { ok: false, code: 'rate_limited', error: 'Too many imports. Try again in a few minutes.' });
    }
    try {
      const active = provider ?? getProvider();
      if (!active.configured()) throw new ImportError(503, 'provider_not_configured', `The server has no API key for the ${active.name} import provider.`);
      const body = await readLimitedJson(req);
      const result = await extractProposal(body, { provider: active, vocabulary: vocabulary ?? await defaultVocabulary(), readPdf });
      return send(res, 200, { ok: true, proposal: result.proposal, modelCalls: result.modelCalls });
    } catch (err) {
      if (err instanceof ImportError) return send(res, err.status, { ok: false, code: err.code, error: err.message });
      console.error('import/extract failed:', err?.message || err);
      return send(res, 500, { ok: false, code: 'server_error', error: 'The import could not be completed.' });
    }
  };
}

export default createHandler();
