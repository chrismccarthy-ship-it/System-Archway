import { useMemo, useState } from "react";
import { Download, Printer } from "lucide-react";
import { useStore } from "../lib/store";
import { Card, KPI, Toggle } from "../components/ui";
import { AreaTrend, Donut, HBar, RateChart, VolumeChart } from "../components/charts";
import { fmtDate, fmtMs, fmtNum, fmtPct, pct, quantile } from "../lib/format";

const SECTIONS = [["summary", "Executive summary"], ["volume", "Volume & success rate"], ["workflows", "Success rate by workflow"], ["latency", "Latency p50 / p95"], ["errors", "Errors by code and application"], ["agents", "Agent runs & model tokens"], ["incidents", "Incident response (MTTA / MTTR)"], ["channels", "Notification delivery"]] as const;
type SectionId = (typeof SECTIONS)[number][0];
const COLORS = ["#56C1F5", "#A78BFA", "#34D3B7", "#F2B84B", "#F0796B", "#F16DA9", "#7DD87D", "#6EA8FE"];

export default function Analytics() {
  const s = useStore();
  const [days, setDays] = useState(14);
  const [on, setOn] = useState<Record<SectionId, boolean>>(Object.fromEntries(SECTIONS.map(([id]) => [id, true])) as Record<SectionId, boolean>);
  const now = Date.now();
  const cutoff = now - days * 86_400_000;
  const ex = useMemo(() => s.executions.filter((e) => new Date(e.createdAt).getTime() > cutoff), [s.executions, cutoff]);
  const done = ex.filter((e) => e.status !== "RUNNING");
  const ok = done.filter((e) => e.status === "COMPLETED");
  const failed = done.filter((e) => e.error);
  const durs = ok.map((e) => e.durationMs ?? 0).filter(Boolean);

  const byDay = useMemo(() => { const m = new Map<string, { day: string; completed: number; errored: number; other: number; durs: number[]; tokens: number }>(); for (let d = days - 1; d >= 0; d--) { const k = fmtDate(new Date(now - d * 86_400_000).toISOString()); m.set(k, { day: k, completed: 0, errored: 0, other: 0, durs: [], tokens: 0 }); } for (const e of ex) { const r = m.get(fmtDate(e.createdAt)); if (!r) continue; if (e.status === "COMPLETED") r.completed++; else if (e.error) r.errored++; else r.other++; if (e.durationMs) r.durs.push(e.durationMs); r.tokens += e.nodes.reduce((x, n) => x + (n.tokens ?? 0), 0); } return [...m.values()].map((r) => ({ ...r, rate: Math.round(pct(r.completed, r.completed + r.errored + r.other) * 10) / 10, p95: Math.round(quantile(r.durs, 0.95) / 100) / 10, p50: Math.round(quantile(r.durs, 0.5) / 100) / 10 })); }, [ex, days, now]);
  const chartDays = useMemo(() => byDay.map(({ durs: _d, ...r }) => r), [byDay]);
  const byWf = useMemo(() => s.workflows.map((w) => { const r = done.filter((e) => e.workflowId === w.id); const o = r.filter((e) => e.status === "COMPLETED"); const d = o.map((e) => e.durationMs ?? 0).filter(Boolean); return { name: w.name, runs: r.length, rate: pct(o.length, r.length), p50: quantile(d, 0.5), p95: quantile(d, 0.95), failed: r.length - o.length }; }).filter((x) => x.runs).sort((a, b) => a.rate - b.rate), [s.workflows, done]);
  const byCode = useMemo(() => { const m = new Map<string, number>(); failed.forEach((e) => m.set(e.error!.code ?? "UNKNOWN", (m.get(e.error!.code ?? "UNKNOWN") ?? 0) + 1)); return [...m.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value); }, [failed]);
  const byApp = useMemo(() => { const m = new Map<string, number>(); failed.forEach((e) => m.set(e.app.name, (m.get(e.app.name) ?? 0) + 1)); return [...m.entries()].map(([name, value], i) => ({ name, value, color: COLORS[i % COLORS.length] })).sort((a, b) => b.value - a.value); }, [failed]);
  const byAgent = useMemo(() => s.agents.map((a) => { const r = ex.filter((e) => e.agentId === a.id); return { name: a.name, runs: r.length, failed: r.filter((e) => e.error).length, tokens: r.reduce((x, e) => x + e.nodes.reduce((y, n) => y + (n.tokens ?? 0), 0), 0), model: `${a.model.gateway}/${a.model.model}` }; }), [s.agents, ex]);
  const incStats = useMemo(() => { const inc = s.incidents; const acked = inc.filter((i) => i.acknowledgedAt); const res = inc.filter((i) => i.resolvedAt); const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0); return { total: inc.length, open: inc.filter((i) => i.status === "open").length, mtta: avg(acked.map((i) => +new Date(i.acknowledgedAt!) - +new Date(i.firstSeen))), mttr: avg(res.map((i) => +new Date(i.resolvedAt!) - +new Date(i.firstSeen))), bySev: (["critical", "high", "medium", "low"] as const).map((sv, i) => ({ name: sv, value: inc.filter((x) => x.severity === sv).length, color: ["#F16D6D", "#F0796B", "#F2B84B", "#8DA2BA"][i] })) }; }, [s.incidents]);
  const chanStats = useMemo(() => s.channels.map((c) => { const d = s.deliveries.filter((x) => x.channelId === c.id); return { name: c.name, sent: d.filter((x) => x.status === "sent").length, simulated: d.filter((x) => x.status === "simulated").length, failed: d.filter((x) => x.status === "failed").length }; }), [s.channels, s.deliveries]);
  const totalTokens = byAgent.reduce((x, a) => x + a.tokens, 0);

  const report = () => ({ generatedAt: new Date().toISOString(), organisation: s.settings.orgName, environment: s.settings.environment, mode: s.settings.mode, rangeDays: days, summary: { executions: ex.length, completed: ok.length, failed: failed.length, successRatePct: pct(ok.length, done.length), p50Ms: quantile(durs, 0.5), p95Ms: quantile(durs, 0.95), tokens: totalTokens }, daily: byDay.map(({ durs: _d, ...r }) => r), workflows: byWf, errorsByCode: byCode, errorsByApp: byApp.map(({ color: _c, ...r }) => r), agents: byAgent, incidents: { ...incStats, bySeverity: incStats.bySev.map(({ color: _c, ...r }) => r), bySev: undefined }, channels: chanStats });
  const dl = (name: string, body: string, type: string) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([body], { type })); a.download = name; a.click(); };
  const exportJson = () => dl(`agent-ops-report-${fmtDate(new Date().toISOString())}.json`, JSON.stringify(report(), null, 2), "application/json");
  const exportCsv = () => { const rows: string[][] = [["section", "name", "metric", "value"]]; const push = (sec: string, name: string, o: Record<string, unknown>) => Object.entries(o).forEach(([k, v]) => rows.push([sec, name, k, String(v ?? "")])); const r = report(); push("summary", "all", r.summary); r.daily.forEach((d) => push("daily", d.day, d)); r.workflows.forEach((w) => push("workflow", w.name, w)); r.errorsByCode.forEach((e) => push("error_code", e.name, { count: e.value })); r.errorsByApp.forEach((e) => push("error_app", e.name, { count: e.value })); r.agents.forEach((a) => push("agent", a.name, a)); r.channels.forEach((c) => push("channel", c.name, c)); dl(`agent-ops-report-${fmtDate(new Date().toISOString())}.csv`, rows.map((x) => x.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n"), "text/csv"); };

  return (
    <>
      <div className="page-h no-print">
        <div><h1>Analytics & Reports</h1><p>Operational metrics across agents, workflows, applications and incidents. Toggle sections, pick a range, then export or print the report.</p></div>
        <div className="actions">
          <div className="tchips">{[7, 14, 30].map((d) => <button key={d} className={`tchip ${days === d ? "on" : ""}`} onClick={() => setDays(d)}>{d}d</button>)}</div>
          <button className="btn" onClick={exportCsv}><Download size={14} /> CSV</button><button className="btn" onClick={exportJson}><Download size={14} /> JSON</button><button className="btn primary" onClick={() => window.print()}><Printer size={14} /> Print / PDF</button>
        </div>
      </div>
      <Card className="no-print" style={{ marginBottom: 14 }}><div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>{SECTIONS.map(([id, label]) => <Toggle key={id} on={on[id]} onChange={(v) => setOn({ ...on, [id]: v })} label={label} />)}</div></Card>

      <div className="print-only" style={{ marginBottom: 14 }}><h1 style={{ margin: 0 }}>Agent Ops report · {s.settings.orgName}</h1><p className="hint">{s.settings.environment} · last {days} days · generated {new Date().toLocaleString()}</p></div>

      {on.summary && <section className="grid g6" style={{ marginBottom: 14 }}>
        <KPI label="Executions" value={fmtNum(ex.length)} delta={`${days} days`} /><KPI label="Success rate" value={fmtPct(pct(ok.length, done.length))} tone={pct(ok.length, done.length) >= 95 ? "up" : "down"} delta={`${fmtNum(failed.length)} failed`} />
        <KPI label="p50 / p95" value={`${fmtMs(quantile(durs, 0.5))} / ${fmtMs(quantile(durs, 0.95))}`} delta="completed runs" /><KPI label="Model tokens" value={fmtNum(totalTokens)} delta="LLM nodes" />
        <KPI label="Incidents" value={fmtNum(incStats.total)} delta={`${incStats.open} open`} tone={incStats.open ? "down" : "up"} /><KPI label="MTTR" value={incStats.mttr ? `${(incStats.mttr / 3_600_000).toFixed(1)}h` : "—"} delta={incStats.mtta ? `MTTA ${(incStats.mtta / 60_000).toFixed(0)}m` : "no acks yet"} />
      </section>}
      {on.volume && <section className="grid g2" style={{ marginBottom: 14 }}><Card title="Execution volume" sub="per day"><div className="chart-wrap"><VolumeChart data={byDay} /></div></Card><Card title="Success rate & p95" sub="per day"><div className="chart-wrap"><RateChart data={byDay} /></div></Card></section>}
      {on.workflows && <section style={{ marginBottom: 14 }}><Card title="Success rate by workflow" sub="lowest first" className="pad0"><table className="tbl"><thead><tr><th>Workflow</th><th>Runs</th><th>Failed</th><th>Success</th><th>p50</th><th>p95</th><th style={{ width: "30%" }}></th></tr></thead><tbody>{byWf.map((w) => <tr key={w.name}><td className="name">{w.name}</td><td className="mono">{w.runs}</td><td className="mono" style={{ color: w.failed ? "var(--bad)" : undefined }}>{w.failed}</td><td className="mono">{fmtPct(w.rate)}</td><td className="mono">{fmtMs(w.p50)}</td><td className="mono">{fmtMs(w.p95)}</td><td><div className="bar"><i style={{ width: `${w.rate}%`, background: w.rate < 90 ? "var(--bad)" : w.rate < 97 ? "var(--warn)" : "var(--good)" }} /></div></td></tr>)}</tbody></table></Card></section>}
      {on.latency && <section className="grid g2" style={{ marginBottom: 14 }}><Card title="p50 latency" sub="seconds, completed runs"><div className="chart-wrap"><AreaTrend data={chartDays} key1="p50" color="#6EA8FE" /></div></Card><Card title="p95 latency" sub="seconds, completed runs"><div className="chart-wrap"><AreaTrend data={chartDays} key1="p95" color="#F2B84B" /></div></Card></section>}
      {on.errors && <section className="grid g2" style={{ marginBottom: 14 }}><Card title="Failures by error code" sub={`${failed.length} failed executions`}><div className="chart-wrap"><HBar data={byCode} color="#F16D6D" nameKey="name" valKey="value" /></div></Card><Card title="Failures by application"><div className="chart-wrap"><Donut data={byApp} /></div></Card></section>}
      {on.agents && <section style={{ marginBottom: 14 }}><Card title="Agent runs & model usage" className="pad0"><table className="tbl"><thead><tr><th>Agent</th><th>Model</th><th>Runs</th><th>Failed</th><th>Tokens</th><th>Tokens / run</th></tr></thead><tbody>{byAgent.map((a) => <tr key={a.name}><td className="name">{a.name}</td><td className="mono">{a.model}</td><td className="mono">{a.runs}</td><td className="mono" style={{ color: a.failed ? "var(--bad)" : undefined }}>{a.failed}</td><td className="mono">{fmtNum(a.tokens)}</td><td className="mono">{a.runs ? fmtNum(Math.round(a.tokens / a.runs)) : "—"}</td></tr>)}</tbody></table></Card></section>}
      {on.incidents && <section className="grid g2" style={{ marginBottom: 14 }}><Card title="Incidents by severity"><div className="chart-wrap"><Donut data={incStats.bySev} /></div></Card><Card title="Incident response"><dl className="kv"><dt>Total incidents</dt><dd>{incStats.total}</dd><dt>Open</dt><dd>{incStats.open}</dd><dt>Mean time to acknowledge</dt><dd>{incStats.mtta ? `${(incStats.mtta / 60_000).toFixed(0)} min` : "—"}</dd><dt>Mean time to resolve</dt><dd>{incStats.mttr ? `${(incStats.mttr / 3_600_000).toFixed(1)} h` : "—"}</dd><dt>Resolved</dt><dd>{s.incidents.filter((i) => i.status === "resolved").length}</dd></dl></Card></section>}
      {on.channels && <section style={{ marginBottom: 14 }}><Card title="Notification delivery" className="pad0"><table className="tbl"><thead><tr><th>Channel</th><th>Sent</th><th>Simulated</th><th>Failed</th></tr></thead><tbody>{chanStats.map((c) => <tr key={c.name}><td className="name">{c.name}</td><td className="mono">{c.sent}</td><td className="mono">{c.simulated}</td><td className="mono" style={{ color: c.failed ? "var(--bad)" : undefined }}>{c.failed}</td></tr>)}</tbody></table></Card></section>}
    </>
  );
}
