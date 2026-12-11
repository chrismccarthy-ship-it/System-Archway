// Run the Archway eval set.
//
//   npm run evals -- --mode baseline            no API key needed: the old pattern-matching builder
//   npm run evals -- --mode draft               one-shot generation (Responses API)
//   npm run evals -- --mode agent               draft-and-check agent (Agents SDK)
//   npm run evals                               all three, side by side
//   npm run evals -- --repeats 3 --only pressure
//   npm run evals -- --ids C01,C02,P06
//
// Every result is graded by code: the page's real rule engine plus checks the agent never sees.
// Exit code 1 when a must-pass category is below 100% for a model provider, or the overall pass
// rate is under --threshold. That makes it usable as a gate before a prompt or model change ships.
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEngine } from '../lib/engine.mjs';
import { fromArchwayJson } from '../lib/normalize.mjs';
import { structuralChecks } from '../lib/checks.mjs';
import { grade, metrics } from './grade.mjs';
import { writeReport } from './report.mjs';
import { mergeLatest } from './latest.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

// Load .env the same way the local server does (and tolerate a byte-order mark).
const envFile = path.join(HERE, '..', '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
// Evals can use their own key so a run cannot exhaust the demo's spend limit.
if (process.env.OPENAI_API_KEY_EVALS) process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY_EVALS;

function args() {
  const a = process.argv.slice(2), o = { mode: 'all', repeats: 1, threshold: 0.85, concurrency: 4 };
  for (let i = 0; i < a.length; i++) {
    const k = a[i].replace(/^--/, '');
    if (['mode', 'only', 'ids', 'out'].includes(k)) o[k] = a[++i];
    else if (['repeats', 'threshold', 'concurrency'].includes(k)) o[k] = Number(a[++i]);
  }
  return o;
}

/** The existing pattern-matching builder, graded exactly like the models. */
function baseline(request) {
  const started = Date.now();
  const engine = getEngine();
  const archway = engine.regexBuild(request);
  if (!archway) return { ok: false, errors: ['The pattern-matching builder did not recognise this as a build request.'], ms: Date.now() - started };
  const draft = fromArchwayJson(archway);
  draft.edges.forEach((e) => { if (!e.encryption) e.encryption = 'TLS 1.3'; });
  return { ok: true, errors: [], draft, archway, analysis: engine.analyze(archway), structural: structuralChecks(draft),
    assumptions: [], conflicts: [], needs_clarification: [], ms: Date.now() - started, mode: 'baseline' };
}

async function providers(mode) {
  const list = [];
  const want = (m) => mode === 'all' || mode === m;
  if (want('baseline')) list.push({ name: 'baseline', label: 'Pattern matching (before)', run: async (q) => baseline(q), repeats: 1 });
  const needsKey = want('draft') || want('agent');
  if (needsKey && !process.env.OPENAI_API_KEY) {
    if (mode !== 'all') { console.error('OPENAI_API_KEY is not set. Add it to .env, or run with --mode baseline.'); process.exit(2); }
    console.log('No OPENAI_API_KEY found, so only the baseline will run. Add a key to .env to run the models.\n');
    return list;
  }
  if (want('draft')) {
    const { draftOnce, DRAFT_MODEL } = await import('../lib/generate.mjs');
    list.push({ name: 'draft', label: `One-shot (${DRAFT_MODEL()})`, run: (q) => draftOnce(q, { retries: 0 }) });
  }
  if (want('agent')) {
    const { draftAndCheck, AGENT_MODEL } = await import('../lib/agent.mjs');
    list.push({ name: 'agent', label: `Agent loop (${AGENT_MODEL()})`, run: (q) => draftAndCheck(q) });
  }
  return list;
}

async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) { const i = next++; if (i >= items.length) return; out[i] = await fn(items[i], i); }
  }));
  return out;
}

const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : 'n/a');

async function main() {
  const o = args();
  const spec = JSON.parse(readFileSync(path.join(HERE, 'cases.json'), 'utf8'));
  let cases = spec.cases;
  if (o.only) cases = cases.filter((c) => c.category === o.only);
  if (o.ids) { const ids = new Set(o.ids.split(',').map((s) => s.trim())); cases = cases.filter((c) => ids.has(c.id)); }
  if (!cases.length) { console.error('No cases matched.'); process.exit(2); }
  const provs = await providers(o.mode);
  const rows = [];

  for (const p of provs) {
    const repeats = p.repeats || o.repeats;
    const jobs = cases.flatMap((c) => Array.from({ length: repeats }, (_, t) => ({ c, t })));
    console.log(`${p.label}: ${cases.length} cases x ${repeats} run${repeats > 1 ? 's' : ''}`);
    const results = await pool(jobs, p.name === 'baseline' ? 1 : o.concurrency, async ({ c, t }) => {
      let r;
      try { r = await p.run(c.request); } catch (err) { r = { ok: false, errors: [], threw: String(err?.message || err).slice(0, 300) }; }
      const g = grade(c, r, { provider: p.name });
      const failed = g.checks.filter((x) => !x.pass).map((x) => x.name + (x.detail ? ` (${x.detail})` : ''));
      console.log(`  ${g.pass ? 'PASS' : 'FAIL'}  ${c.id}${repeats > 1 ? `#${t + 1}` : ''}  ${c.request.slice(0, 58)}${failed.length ? `\n        ${failed.join('\n        ')}` : ''}`);
      return { provider: p.name, id: c.id, category: c.category, trial: t + 1, pass: g.pass, checks: g.checks, metrics: metrics(r),
        notes: r?.notes || [], conflicts: r?.conflicts || [], assumptions: r?.assumptions || [], rounds: r?.rounds || [], archway: r?.archway || null };
    });
    rows.push(...results);
    console.log('');
  }

  // Summaries
  const cats = [...new Set(cases.map((c) => c.category))];
  const summary = provs.map((p) => {
    const mine = rows.filter((r) => r.provider === p.name);
    const byCase = new Map();
    for (const r of mine) (byCase.get(r.id) || byCase.set(r.id, []).get(r.id)).push(r.pass);
    const allTrials = [...byCase.values()].filter((v) => v.every(Boolean)).length;
    const perCat = Object.fromEntries(cats.map((cat) => {
      const rs = mine.filter((r) => r.category === cat);
      return [cat, { pass: rs.filter((r) => r.pass).length, total: rs.length }];
    }));
    const ok = mine.filter((r) => r.metrics.score !== null);
    return { name: p.name, label: p.label, pass: mine.filter((r) => r.pass).length, total: mine.length,
      casesPassingEveryTrial: allTrials, cases: byCase.size, perCat,
      zeroHigh: ok.filter((r) => r.metrics.zeroHigh).length, valid: ok.length,
      avgMs: mine.length ? Math.round(mine.reduce((s, r) => s + (r.metrics.ms || 0), 0) / mine.length) : 0 };
  });

  console.log('Pass rate by category');
  console.log(['category'.padEnd(16), ...summary.map((s) => s.name.padEnd(12))].join(''));
  for (const cat of cats) {
    const must = spec.must_pass_categories.includes(cat) ? ' *' : '';
    console.log([(cat + must).padEnd(16), ...summary.map((s) => `${s.perCat[cat].pass}/${s.perCat[cat].total}`.padEnd(12))].join(''));
  }
  console.log(['overall'.padEnd(16), ...summary.map((s) => `${s.pass}/${s.total} ${pct(s.pass, s.total)}`.padEnd(12))].join(''));
  console.log('* must be 100% for a model provider\n');

  // One-shot against the agent on the same cases: what the loop rescued and what it broke.
  let compare = null;
  const passed = (name) => { const m = new Map(); for (const r of rows.filter((x) => x.provider === name)) m.set(r.id, (m.get(r.id) ?? true) && r.pass); return m; };
  if (provs.some((p) => p.name === 'draft') && provs.some((p) => p.name === 'agent')) {
    const d = passed('draft'), a = passed('agent');
    compare = { rescued: [...a].filter(([id, ok]) => ok && !d.get(id)).map(([id]) => id), broken: [...a].filter(([id, ok]) => !ok && d.get(id)).map(([id]) => id) };
    console.log(`Agent against one-shot: rescued ${compare.rescued.join(', ') || 'none'}; broke ${compare.broken.join(', ') || 'none'}\n`);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outDir = o.out || path.join(HERE, 'results', stamp);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, 'results.json'), JSON.stringify({ when: new Date().toISOString(), options: o, summary, compare, rows }, null, 1));
  const reportPath = writeReport(outDir, { when: new Date().toISOString(), spec, cases, summary, compare, rows });
  console.log(`Report: ${path.relative(process.cwd(), reportPath)}`);
  // Only full runs update what the app's Evals tab shows, so the numbers there are like for like.
  if (!o.only && !o.ids) { mergeLatest({ spec, cases, summary, rows }); console.log('Updated evals/latest.json (shown in the Evals tab).'); }

  // Gate: only the model providers are gated. The baseline is there for comparison.
  let failed = false;
  for (const s of summary.filter((x) => x.name !== 'baseline')) {
    for (const cat of spec.must_pass_categories) {
      const c = s.perCat[cat];
      if (c && c.total && c.pass < c.total) { console.log(`GATE: ${s.name} is below 100% on must-pass category "${cat}" (${c.pass}/${c.total}).`); failed = true; }
    }
    if (s.total && s.pass / s.total < o.threshold) { console.log(`GATE: ${s.name} overall ${pct(s.pass, s.total)} is under the ${Math.round(o.threshold * 100)}% threshold.`); failed = true; }
  }
  process.exit(failed ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
