// GET /api/evals  ->  the latest eval run per provider, for the Evals tab. Read-only, no model calls.
import { send } from '../lib/http.mjs';
import { readLatest } from '../evals/latest.mjs';

export default function handler(_req, res) {
  const latest = readLatest();
  send(res, 200, latest ? { ok: true, ...latest } : { ok: true, empty: true });
}
