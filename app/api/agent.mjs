// POST /api/agent  { "request": "..." }  ->  newline-delimited JSON:
//   {"type":"round", ...} after every analysis round, then {"type":"final", "result": {...}}
// Streaming keeps the connection open during a long run and lets the page show progress.
import { gate, publicResult, errorMessage } from '../lib/http.mjs';
import { draftAndCheck } from '../lib/agent.mjs';

export default async function handler(req, res) {
  const request = await gate(req, res);
  if (request === null) return;
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-transform');
  res.setHeader('X-Accel-Buffering', 'no');
  const write = (event) => res.write(JSON.stringify(event) + '\n');
  write({ type: 'started' });
  try {
    const result = await draftAndCheck(request, { emit: write });
    write({ type: 'final', result: publicResult(result) });
  } catch (err) {
    write({ type: 'error', error: errorMessage(err) });
  }
  res.end();
}
