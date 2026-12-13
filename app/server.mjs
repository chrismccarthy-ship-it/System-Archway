// Local server: serves the pages in public/ and the same API handlers Vercel runs.
//   npm start      then open http://localhost:3000
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// Load .env before the handlers read process.env. Tolerates the byte-order mark that
// Windows PowerShell 5 adds when a file is written with -Encoding utf8.
const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

const routes = {
  '/api/health': (await import('./api/health.mjs')).default,
  '/api/generate': (await import('./api/generate.mjs')).default,
  '/api/agent': (await import('./api/agent.mjs')).default,
  '/api/evals': (await import('./api/evals.mjs')).default,
  '/api/import/extract': (await import('./api/import/extract.mjs')).default,
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const PUBLIC = path.join(ROOT, 'public');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const handler = routes[url.pathname];
  if (handler) {
    try { await handler(req, res); } catch (err) {
      console.error(err);
      if (!res.headersSent) { res.statusCode = 500; res.setHeader('Content-Type', 'application/json'); }
      res.end(JSON.stringify({ ok: false, error: 'Server error.' }));
    }
    return;
  }
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
  const file = path.join(PUBLIC, rel);
  if (!file.startsWith(PUBLIC + path.sep) || !existsSync(file) || !statSync(file).isFile()) { res.statusCode = 404; res.end('Not found'); return; }
  res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
  res.end(readFileSync(file));
});

const port = Number(process.env.PORT || 3000);
server.listen(port, () => {
  console.log(`Archway is running at http://localhost:${port}`);
  console.log(process.env.OPENAI_API_KEY ? 'AI drafting is on.' : 'No OPENAI_API_KEY found. The page works, with the offline pattern-matching builder only.');
  if (process.env.APP_PASSCODE) console.log('A passcode is required for AI calls.');
});
