// POST /api/generate  { "request": "..." }  ->  one validated, analysed draft
import { gate, send, publicResult, errorMessage } from '../lib/http.mjs';
import { draftOnce } from '../lib/generate.mjs';

export default async function handler(req, res) {
  const request = await gate(req, res);
  if (request === null) return;
  try {
    send(res, 200, publicResult(await draftOnce(request)));
  } catch (err) {
    send(res, 502, { ok: false, error: errorMessage(err) });
  }
}
