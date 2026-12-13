import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useStore } from "../lib/store";
import { Card, KPI, Sev, StatusChip, Chip, AppIcon } from "../components/ui";
import { RateChart, VolumeChart } from "../components/charts";
import { ago, fmtMs, fmtNum, fmtPct, pct, quantile, fmtDate } from "../lib/format";

export default function Overview() {
  const s = useStore();
  const now = Date.now();
  const last24 = s.executions.filter((e) => now - new Date(e.createdAt).getTime() < 86_400_000);
  const prev24 = s.executions.filter((e) => { const d = now - new Date(e.createdAt).getTime(); return d >= 86_400_000 && d < 2 * 86_400_000; });
  const ok24 = last24.filter((e) => e.status === "COMPLETED").length;
  const bad24 = last24.filter((e) => e.status === "ERRORED" || e.status === "TIMED_OUT").length;
  const okPrev = prev24.filter((e) => e.status === "COMPLETED").length;
  const rate = pct(ok24, last24.filter((e) => e.status !== "RUNNING").length);
  const ratePrev = pct(okPrev, prev24.filter((e) => e.status !== "RUNNING").length);
  const p95 = quantile(last24.map((e) => e.durationMs ?? 0).filter(Boolean), 0.95);
  const open = s.incidents.filter((i) => i.status !== "resolved");
  const connected = s.apps.filter((a) => a.connected).length;

  const byDay = useMemo(() => {
    const m = new Map<string, { day: string; completed: number; errored: number; other: number; durs: number[] }>();
    for (let d = 13; d >= 0; d--) { const k = fmtDate(new Date(now - d * 86_400_000).toISOString()); m.set(k, { day: k, completed: 0, errored: 0, other: 0, durs: [] }); }
    for (const e of s.executions) {
      const k = fmtDate(e.createdAt); const r = m.get(k); if (!r) continue;
      if (e.status === "COMPLETED") r.completed++; else if (e.status === "ERRORED" || e.status === "TIMED_OUT") r.errored++; else r.other++;
      if (e.durationMs) r.durs.push(e.durationMs);
    }
    return [...m.values()].map((r) => ({ ...r, rate: Math.round(pct(r.completed, r.completed + r.errored + r.other) * 10) / 10, p95: Math.round(quantile(r.durs, 0.95) / 100) / 10 }));
  }, [s.executions, now]);

  const recentFailures = s.executions.filter((e) => e.error).slice(0, 6);
  const delta = (a: number, b: number, suffix = "") => (b === 0 ? "" : `${a >= b ? "▲" : "▼"} ${Math.abs(a - b).toFixed(suffix ? 1 : 0)}${suffix} vs prior 24h`);

  return (
    <>
      <div className="page-h">
        <div><h1>Overview</h1><p>Health of every agent and integration in the last 24 hours. Open an incident to see the trace, or jump to a page from the rail.</p></div>
        <div className="actions"><Link className="btn primary" to="/agents?new=1">＋ New agent</Link><Link className="btn" to="/analytics">⎙ Build report</Link><a className="btn" href="archway.html?template=agentfabric&live=1" title="Open the architecture canvas with this console's health overlaid on the diagram">⇆ Live on canvas</a></div>
      </div>
      {s.liveError && <div className="banner">Cobalt sync failed: {s.liveError}. Showing nothing until it recovers — check the session token in Settings.</div>}
      {s.settings.mode === "demo" && <div className="banner info">Demo data is deterministic and generated in the browser. Add a Cobalt session token in <Link to="/settings">Settings</Link> to read your real executions, apps and workflows.</div>}
      <div className="grid g6" style={{ marginBottom: 14 }}>
        <KPI label="Executions · 24h" value={fmtNum(last24.length)} delta={delta(last24.length, prev24.length)} tone={last24.length >= prev24.length ? "up" : "down"} />
        <KPI label="Success rate" value={fmtPct(rate)} delta={delta(rate, ratePrev, "pt")} tone={rate >= ratePrev ? "up" : "down"} />
        <KPI label="Failures · 24h" value={fmtNum(bad24)} delta={`${fmtNum(open.length)} open incidents`} tone={bad24 ? "down" : ""} />
        <KPI label="p95 duration" value={fmtMs(p95)} delta="completed runs, 24h" />
        <KPI label="Active agents" value={`${s.agents.filter((a) => a.status === "active").length} / ${s.agents.length}`} delta={`${s.agents.filter((a) => a.status === "paused").length} paused`} />
        <KPI label="Connected apps" value={`${connected} / ${s.apps.length}`} delta={s.apps.some((a) => a.reauthRequired) ? `${s.apps.filter((a) => a.reauthRequired).length} need re-auth` : "all healthy"} tone={s.apps.some((a) => a.reauthRequired) ? "down" : "up"} />
      </div>
      <div className="grid g2" style={{ marginBottom: 14 }}>
        <Card title="Execution volume" sub="14 days · completed / stopped / failed"><div className="chart-wrap"><VolumeChart data={byDay} /></div></Card>
        <Card title="Success rate & p95 latency" sub="daily"><div className="chart-wrap"><RateChart data={byDay} /></div></Card>
      </div>
      <div className="grid g2">
        <Card className="pad0">
          <div style={{ padding: "0 16px 10px" }}><h3 style={{ margin: "14px 0 6px" }}>Open incidents<span className="sub"><Link to="/errors">all errors →</Link></span></h3></div>
          {open.length === 0 ? <div className="empty"><b>No open incidents</b>Everything that failed has been resolved.</div> : (
            <table className="tbl"><tbody>
              {open.slice(0, 6).map((i) => (
                <tr key={i.id} className="row"><td><Sev sev={i.severity} /></td><td><div className="name">{i.workflowName}</div><div className="mono">{i.code} · {i.nodeName}</div></td><td className="mono">{i.count}×</td><td className="mono">{ago(i.lastSeen)}</td></tr>
              ))}
            </tbody></table>
          )}
        </Card>
        <Card className="pad0">
          <div style={{ padding: "0 16px 10px" }}><h3 style={{ margin: "14px 0 6px" }}>Latest failures<span className="sub"><Link to="/observability?status=ERRORED">executions →</Link></span></h3></div>
          <table className="tbl"><tbody>
            {recentFailures.map((e) => (
              <tr key={e.id} className="row"><td style={{ width: 36 }}><AppIcon slug={e.app.slug} name={e.app.name} size={24} /></td><td><div className="name">{e.workflowName}</div><div className="mono">{e.error?.message}</div></td><td><StatusChip status={e.status} /></td><td className="mono">{ago(e.createdAt)}</td></tr>
            ))}
          </tbody></table>
        </Card>
      </div>
      <div className="grid g3" style={{ marginTop: 14 }}>
        {s.agents.slice(0, 6).map((a) => {
          const runs = last24.filter((e) => e.agentId === a.id);
          const fails = runs.filter((e) => e.error).length;
          return (
            <Card key={a.id}>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <div style={{ flex: 1 }}><div className="name" style={{ fontWeight: 700, fontFamily: "var(--disp)" }}>{a.name}</div><div className="hint">{a.trigger.source}{a.trigger.event ? ` · ${a.trigger.event}` : a.trigger.cron ? ` · ${a.trigger.cron}` : ""}</div></div>
                <StatusChip status={a.status} />
              </div>
              <div style={{ display: "flex", gap: 14, marginTop: 10 }} className="mono">
                <span><span className="hint">runs 24h </span>{runs.length}</span><span><span className="hint">failed </span><span style={{ color: fails ? "var(--bad)" : "inherit" }}>{fails}</span></span><Chip tone="ai">{a.model.gateway} · {a.model.model}</Chip>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
