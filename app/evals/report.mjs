// Writes a single self-contained HTML report for an eval run.
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pct = (n, d) => (d ? Math.round((100 * n) / d) : 0);

export function writeReport(outDir, { when, spec, cases, summary, compare, rows }) {
  const cats = [...new Set(cases.map((c) => c.category))];
  const provs = summary.map((s) => s.name);
  const cell = (c) => {
    if (!c || !c.total) return '<td class="mut">n/a</td>';
    const p = pct(c.pass, c.total);
    return `<td><span class="bar"><i class="${p === 100 ? 'g' : p >= 70 ? 'w' : 'b'}" style="width:${p}%"></i></span> ${c.pass}/${c.total}</td>`;
  };
  const byKey = new Map();
  for (const r of rows) (byKey.get(`${r.provider}|${r.id}`) || byKey.set(`${r.provider}|${r.id}`, []).get(`${r.provider}|${r.id}`)).push(r);

  const caseRows = cases.map((c) => {
    const tds = provs.map((p) => {
      const trials = byKey.get(`${p}|${c.id}`) || [];
      if (!trials.length) return '<td class="mut">not run</td>';
      const passed = trials.filter((t) => t.pass).length;
      const cls = passed === trials.length ? 'pass' : passed === 0 ? 'fail' : 'mixed';
      const fails = [...new Set(trials.flatMap((t) => t.checks.filter((k) => !k.pass).map((k) => k.name + (k.detail ? `: ${k.detail}` : ''))))];
      const m = trials[0].metrics;
      const meta = m.score === null ? '' : `score ${m.score}, ${m.high} high${m.analysisCalls ? `, ${m.analysisCalls} checks` : ''}`;
      return `<td class="${cls}"><b>${passed}/${trials.length}</b> <span class="mut">${esc(meta)}</span>${fails.length ? `<ul>${fails.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}</td>`;
    }).join('');
    return `<tr><td class="id">${esc(c.id)}<div class="mut">${esc(c.category)}</div></td><td>${esc(c.request)}</td>${tds}</tr>`;
  }).join('\n');

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Archway eval report</title>
<style>
:root{--bg:#0f1220;--panel:#171b2e;--line:#2a3050;--text:#e8eaf6;--mut:#8b93b8;--g:#3ddc97;--w:#f5b942;--b:#ff6b6b}
@media (prefers-color-scheme: light){:root{--bg:#f6f7fb;--panel:#fff;--line:#dfe3ee;--text:#1b2033;--mut:#667}}
body{margin:0;background:var(--bg);color:var(--text);font:14px/1.5 system-ui,Segoe UI,Roboto,sans-serif}
main{max-width:1180px;margin:0 auto;padding:28px 18px 60px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:28px 0 10px;text-transform:uppercase;letter-spacing:.06em;color:var(--mut)}
.mut{color:var(--mut);font-size:12px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;margin-top:16px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:14px}
.card b{font-size:26px;display:block}
table{width:100%;border-collapse:collapse;background:var(--panel);border:1px solid var(--line);border-radius:10px;overflow:hidden}
th,td{padding:8px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
th{font-size:12px;color:var(--mut);font-weight:600}
.bar{display:inline-block;width:70px;height:7px;background:var(--line);border-radius:4px;vertical-align:middle;margin-right:6px;overflow:hidden}
.bar i{display:block;height:100%}.bar .g{background:var(--g)}.bar .w{background:var(--w)}.bar .b{background:var(--b)}
td.pass b{color:var(--g)}td.fail b{color:var(--b)}td.mixed b{color:var(--w)}
td ul{margin:4px 0 0 16px;padding:0;font-size:12px;color:var(--mut)}.id{font-weight:700;white-space:nowrap}
.note{background:var(--panel);border:1px solid var(--line);border-left:3px solid var(--w);border-radius:8px;padding:10px 14px;margin-top:14px}
</style></head><body><main>
<h1>Archway eval report</h1>
<div class="mut">${esc(when)} · ${cases.length} cases · graded by code: Archway's rule engine plus structural checks the agent never sees</div>
<div class="cards">${summary.map((s) => `<div class="card"><div class="mut">${esc(s.label)}</div><b>${pct(s.pass, s.total)}%</b>${s.pass} of ${s.total} runs passed<div class="mut">${s.casesPassingEveryTrial} of ${s.cases} cases passed every run · ${s.zeroHigh} of ${s.valid} valid designs had zero high findings · ${(s.avgMs / 1000).toFixed(1)} s average</div></div>`).join('')}</div>
${compare ? `<div class="note"><b>Agent against one-shot on the same cases.</b> Rescued: ${esc(compare.rescued.join(', ') || 'none')}. Broke: ${esc(compare.broken.join(', ') || 'none')}.</div>` : ''}
<h2>Pass rate by category</h2>
<table><tr><th>Category</th>${summary.map((s) => `<th>${esc(s.label)}</th>`).join('')}</tr>
${cats.map((cat) => `<tr><td>${esc(cat)}${spec.must_pass_categories.includes(cat) ? ' <span class="mut">must be 100%</span>' : ''}</td>${summary.map((s) => cell(s.perCat[cat])).join('')}</tr>`).join('\n')}
</table>
<h2>Every case</h2>
<table><tr><th>Case</th><th>Request</th>${summary.map((s) => `<th>${esc(s.label)}</th>`).join('')}</tr>
${caseRows}
</table>
<h2>How to read this</h2>
<div class="note">A run passes only if every check passes: valid output, references, vocabulary, coverage of the systems the request named, the request's own constraints, the rule-engine findings that must never appear, structural checks, size, and the notes the model was expected to leave. Zero high findings overall is reported but not required. Forty cases is a tripwire for regressions, not a certification: a swing of one or two cases between runs is noise, so compare categories and repeat runs.</div>
</main></body></html>`;
  const file = path.join(outDir, 'report.html');
  writeFileSync(file, html);
  return file;
}
