// Small helpers shared by the Vercel functions and the local server.
import { timingSafeEqual } from 'node:crypto';

export const MAX_REQUEST_CHARS = 2000;

export function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

/** Vercel parses JSON bodies for us; the local server does not. Handle both. */
export async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new Error('Request body is too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

/** If APP_PASSCODE is set, every AI call must carry it. Returns true when the request may proceed. */
export function passcodeOk(req) {
  const expected = process.env.APP_PASSCODE;
  if (!expected) return true;
  const given = String(req.headers['x-archway-passcode'] || '');
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// A simple per-address limit so a shared link cannot run up a bill. It lives in memory, so on a
// serverless host it is a soft limit. The hard limit is the spend cap on the OpenAI project.
const hits = new Map();
// `bucket` gives an endpoint its own count, so a costly one can have a tighter limit.
export function rateLimited(req, { max = Number(process.env.ARCHWAY_RATE_MAX ?? 30), windowMs = 10 * 60 * 1000, bucket = '' } = {}) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim();
  const key = bucket ? `${bucket}:${ip}` : ip;
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > max;
}

/** Shared gate for the AI endpoints. Returns the request text, or null after sending an error. */
export async function gate(req, res) {
  if (req.method !== 'POST') { send(res, 405, { ok: false, error: 'Use POST.' }); return null; }
  if (!passcodeOk(req)) { send(res, 401, { ok: false, error: 'Passcode required.' }); return null; }
  if (rateLimited(req)) { send(res, 429, { ok: false, error: 'Too many requests. Try again in a few minutes.' }); return null; }
  if (!process.env.OPENAI_API_KEY) { send(res, 503, { ok: false, error: 'The server has no OpenAI API key configured.' }); return null; }
  let body;
  try { body = await readJson(req); } catch { send(res, 400, { ok: false, error: 'The request body is not valid JSON.' }); return null; }
  const text = String(body?.request ?? '').trim();
  if (!text) { send(res, 400, { ok: false, error: 'Describe the architecture you want.' }); return null; }
  if (text.length > MAX_REQUEST_CHARS) { send(res, 400, { ok: false, error: `Keep the request under ${MAX_REQUEST_CHARS} characters.` }); return null; }
  return text;
}

/** What the page needs from a result. The validated draft stays on the server. */
export function publicResult(r) {
  const { draft, firstDraft, usage, ...rest } = r;
  return rest;
}

/** A short, safe message for errors that come back from the model provider. */
export function errorMessage(err) {
  const status = err?.status ? ` (HTTP ${err.status})` : '';
  const code = err?.code ? ` [${err.code}]` : '';
  return `${String(err?.message || err).slice(0, 300)}${status}${code}`;
}
