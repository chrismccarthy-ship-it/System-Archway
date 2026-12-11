// The latest full eval run per provider, kept in one small file the app can show in its Evals tab.
// A run updates only the providers it ran, so the baseline and the model runs can arrive separately.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LATEST = path.join(path.dirname(fileURLToPath(import.meta.url)), 'latest.json');

export function readLatest(file = LATEST) {
  if (!existsSync(file)) return null;
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}

function comparison(providers) {
  const d = providers.draft?.byCase, a = providers.agent?.byCase;
  if (!d || !a) return null;
  const all = (c) => c && c.total > 0 && c.pass === c.total;
  const ids = Object.keys(a).filter((id) => d[id]);
  return { rescued: ids.filter((id) => all(a[id]) && !all(d[id])), broken: ids.filter((id) => !all(a[id]) && all(d[id])) };
}

/** Merge one run into the latest file. Returns the merged object. */
export function mergeLatest({ spec, cases, summary, rows, when = new Date().toISOString() }, file = LATEST) {
  const prev = readLatest(file) || { providers: {} };
  const providers = { ...prev.providers };
  for (const s of summary) {
    const byCase = {};
    for (const r of rows.filter((x) => x.provider === s.name)) {
      const c = (byCase[r.id] ||= { pass: 0, total: 0, failed: [], score: r.metrics?.score ?? null, high: r.metrics?.high ?? null });
      c.total += 1;
      if (r.pass) c.pass += 1;
      for (const k of r.checks) if (!k.pass && !c.failed.includes(k.name)) c.failed.push(k.name);
    }
    providers[s.name] = { label: s.label, when, pass: s.pass, total: s.total, cases: s.cases,
      casesPassingEveryTrial: s.casesPassingEveryTrial, perCat: s.perCat, zeroHigh: s.zeroHigh, valid: s.valid, avgMs: s.avgMs, byCase };
  }
  const merged = {
    updated: when,
    must_pass_categories: spec.must_pass_categories,
    cases: cases.map((c) => ({ id: c.id, category: c.category, request: c.request })),
    providers,
    compare: comparison(providers),
  };
  writeFileSync(file, JSON.stringify(merged, null, 1));
  return merged;
}
