import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, RotateCcw, Square } from "lucide-react";
import { useStore } from "../lib/store";
import type { ExecStatus, ExecutionRecord } from "../lib/types";
import { AppIcon, Card, Chip, Drawer, Empty, JsonView, StatusChip } from "../components/ui";
import { ago, fmtMs, fmtTime } from "../lib/format";

const STATUSES: ExecStatus[] = ["RUNNING", "COMPLETED", "ERRORED", "TIMED_OUT", "STOPPED", "STOPPING"];

export default function Observability() {
  const s = useStore();
  const [params, setParams] = useSearchParams();
  const [sel, setSel] = useState<ExecutionRecord | null>(null);
  const status = params.get("status") ?? "";
  const q = params.get("q") ?? "";
  const source = params.get("source") ?? "";
  const agent = params.get("agent") ?? "";
  const workflow = params.get("workflow") ?? "";
  const range = params.get("range") ?? "7d";
  const set = (k: string, v: string) => { if (v) params.set(k, v); else params.delete(k); setParams(params, { replace: true }); };
  const cutoff = Date.now() - (range === "24h" ? 1 : range === "7d" ? 7 : 30) * 86_400_000;

  const list = useMemo(() => s.executions.filter((e) =>
    new Date(e.createdAt).getTime() > cutoff && (!status || e.status === status) && (!source || e.source === source) && (!agent || e.agentId === agent) && (!workflow || e.workflowId === workflow) &&
    (!q || `${e.workflowName} ${e.app.name} ${e.id} ${e.error?.message ?? ""} ${e.error?.code ?? ""}`.toLowerCase().includes(q.toLowerCase()))), [s.executions, cutoff, status, source, agent, workflow, q]);
  const counts = useMemo(() => Object.fromEntries(STATUSES.map((st) => [st, s.executions.filter((e) => e.status === st && new Date(e.createdAt).getTime() > cutoff).length])), [s.executions, cutoff]);

  const exportCsv = () => {
    const rows = [["id", "workflow", "agent", "app", "status", "source", "type", "environment", "created", "duration_ms", "error_code", "error_message"], ...list.map((e) => [e.id, e.workflowName, s.agentName(e.agentId) ?? "", e.app.name, e.status, e.source, e.type, e.environment, e.createdAt, String(e.durationMs ?? ""), e.error?.code ?? "", e.error?.message ?? ""])];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `executions-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  };

  return (
    <>
      <div className="page-h">
        <div><h1>Executions</h1><p>Every workflow run, with per-node traces, attempts, inputs and outputs. Click a row for the trace; retry or stop from the drawer.</p></div>
        <div className="actions"><button className="btn" onClick={exportCsv}><Download size={14} /> CSV ({list.length})</button></div>
      </div>
      <Card className="pad0" style={{ marginBottom: 14 }}>
        <div style={{ display: "flex", gap: 10, padding: 12, flexWrap: "wrap", alignItems: "center" }}>
          <input placeholder="Search workflow, app, error, id…" value={q} onChange={(e) => set("q", e.target.value)} style={{ width: 260 }} />
          <select value={range} onChange={(e) => set("range", e.target.value)} style={{ width: 120 }}><option value="24h">Last 24h</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option></select>
          <select value={source} onChange={(e) => set("source", e.target.value)} style={{ width: 140 }}><option value="">Any source</option><option>Event</option><option>Schedule</option><option>API Call</option></select>
          <select value={agent} onChange={(e) => set("agent", e.target.value)} style={{ width: 200 }}><option value="">Any agent</option>{s.agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <select value={workflow} onChange={(e) => set("workflow", e.target.value)} style={{ width: 220 }}><option value="">Any workflow</option>{s.workflows.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
          <div className="tchips" style={{ marginLeft: "auto" }}>
            <button className={`tchip ${!status ? "on" : ""}`} onClick={() => set("status", "")}>All</button>
            {STATUSES.filter((st) => counts[st] > 0 || st === "ERRORED" || st === "COMPLETED").map((st) => <button key={st} className={`tchip ${status === st ? "on" : ""}`} onClick={() => set("status", status === st ? "" : st)}>{st.replace("_", " ")} <span className="mono" style={{ opacity: 0.7 }}>{counts[st]}</span></button>)}
          </div>
        </div>
        <div style={{ maxHeight: "calc(100vh - 290px)", overflow: "auto" }}>
          <table className="tbl">
            <thead><tr><th>Workflow</th><th>Agent</th><th>Status</th><th>Progress</th><th>Source</th><th>Env</th><th>Duration</th><th>Started</th><th>Error</th></tr></thead>
            <tbody>
              {list.slice(0, 400).map((e) => (
                <tr key={e.id} className="row" onClick={() => setSel(e)}>
                  <td><div style={{ display: "flex", gap: 8, alignItems: "center" }}><AppIcon slug={e.app.slug} name={e.app.name} size={22} /><div><div className="name">{e.workflowName}</div><div className="mono">{e.id}</div></div></div></td>
                  <td>{s.agentName(e.agentId) ?? <span className="hint">—</span>}</td>
                  <td><StatusChip status={e.status} /></td>
                  <td style={{ width: 90 }}><div className="bar"><i style={{ width: `${e.completion ?? (e.status === "COMPLETED" ? 100 : 0)}%`, background: e.error ? "var(--bad)" : e.status === "RUNNING" ? "var(--warn)" : "var(--c-int)" }} /></div></td>
                  <td className="mono">{e.source}<br /><span style={{ opacity: 0.7 }}>{e.type}</span></td>
                  <td className="mono">{e.environment}</td>
                  <td className="mono">{e.status === "RUNNING" ? <span style={{ color: "var(--warn)" }}>running {ago(e.createdAt)}</span> : fmtMs(e.durationMs)}</td>
                  <td className="mono" title={fmtTime(e.createdAt)}>{ago(e.createdAt)}</td>
                  <td className="mono" style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: e.error ? "var(--bad)" : undefined }}>{e.error?.message ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.length === 0 && <Empty title="No executions match" hint="Widen the time range or clear a filter." />}
        </div>
      </Card>
      {sel && <ExecutionDrawer exec={s.executions.find((e) => e.id === sel.id) ?? sel} onClose={() => setSel(null)} />}
    </>
  );
}

export function ExecutionDrawer({ exec: e, onClose }: { exec: ExecutionRecord; onClose: () => void }) {
  const s = useStore();
  const [tab, setTab] = useState<"trace" | "io" | "raw">("trace");
  const [busy, setBusy] = useState(false);
  const t0 = e.nodes[0]?.started_at ? new Date(e.nodes[0].started_at).getTime() : new Date(e.createdAt).getTime();
  const total = Math.max(1, e.durationMs ?? e.nodes.reduce((x, n) => x + (n.duration_ms ?? 0), 0));
  const tokens = e.nodes.reduce((x, n) => x + (n.tokens ?? 0), 0);
  const retry = async () => { setBusy(true); try { await s.retryExecution(e); onClose(); } catch (err) { s.toast(err instanceof Error ? err.message : String(err), "bad"); } finally { setBusy(false); } };
  return (
    <Drawer title={e.workflowName} onClose={onClose} actions={<>
      {(e.status === "RUNNING" || e.status === "STOPPING") && <button className="btn sm danger" onClick={() => s.stopExecution(e.id)}><Square size={12} /> Stop</button>}
      {e.status !== "RUNNING" && <button className="btn sm primary" disabled={busy} onClick={() => void retry()}><RotateCcw size={12} /> {busy ? "Retrying…" : "Retry"}</button>}
    </>}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}><StatusChip status={e.status} /><Chip>{e.source} · {e.type}</Chip><Chip>{e.environment}</Chip>{s.agentName(e.agentId) && <Chip tone="ai">{s.agentName(e.agentId)}</Chip>}{tokens > 0 && <Chip tone="ai">{tokens.toLocaleString()} tokens</Chip>}</div>
      {e.error && <div className="banner" style={{ borderColor: "rgba(241,109,109,.4)", background: "rgba(241,109,109,.08)" }}><b>{e.error.code}</b>&nbsp;{e.error.message}</div>}
      <dl className="kv"><dt>Execution</dt><dd>{e.id}</dd><dt>Application</dt><dd>{e.app.name}</dd><dt>Trigger</dt><dd>{e.triggerApp ?? "—"}{e.triggerEvent ? ` · ${e.triggerEvent}` : ""}</dd><dt>Started</dt><dd>{fmtTime(e.createdAt)}</dd><dt>Finished</dt><dd>{fmtTime(e.finishedAt)}</dd><dt>Duration</dt><dd>{fmtMs(e.durationMs)}</dd></dl>
      <div className="tchips" style={{ margin: "18px 0 6px" }}>{(["trace", "io", "raw"] as const).map((t) => <button key={t} className={`tchip ${tab === t ? "on" : ""}`} onClick={() => setTab(t)}>{t === "io" ? "Inputs & outputs" : t === "raw" ? "Raw record" : "Node trace"}</button>)}</div>
      {tab === "trace" && (e.nodes.length === 0 ? <Empty title="No node-level trace" hint="This execution record has no nodes. Live Cobalt records include them when the execution detail endpoint returns node data." /> : (
        <div className="steps">
          {e.nodes.map((n) => { const st = n.started_at ? new Date(n.started_at).getTime() - t0 : 0; return (
            <div key={n.node_id} className="step">
              <span className={`dot ${n.node_status}`} />
              <div>
                <div className="nm">{n.node_name} <span className="ty">· {n.node_type}</span></div>
                <div className="mono" style={{ fontSize: 11, color: "var(--faint)" }}>{n.node_status.replace(/_/g, " ")} · attempt {n.attempts_made}/{n.maximum_attempts}{n.duration_ms != null ? ` · ${fmtMs(n.duration_ms)}` : ""}{n.tokens ? ` · ${n.tokens.toLocaleString()} tokens` : ""}</div>
                {n.error && <div style={{ color: "var(--bad)", fontSize: 12, marginTop: 3 }}>{n.error}</div>}
                {n.duration_ms != null && <div className="wf"><i style={{ left: `${(st / total) * 100}%`, width: `${Math.max(1, (n.duration_ms / total) * 100)}%`, background: n.node_type === "llm" ? "var(--c-ai)" : n.node_status === "Success" ? "var(--c-app)" : "var(--bad)" }} /></div>}
              </div>
              <span className="mono" style={{ fontSize: 11, color: "var(--faint)" }}>+{fmtMs(st)}</span>
            </div>
          ); })}
        </div>
      ))}
      {tab === "io" && e.nodes.map((n) => <div key={n.node_id} style={{ marginBottom: 12 }}><div className="nm" style={{ fontWeight: 600, marginBottom: 4 }}>{n.node_name}</div><div className="row2"><div><label className="lbl">Input</label><JsonView data={n.input_data} /></div><div><label className="lbl">Latest output</label><JsonView data={n.latest_output} /></div></div></div>)}
      {tab === "raw" && <JsonView data={e} />}
    </Drawer>
  );
}
