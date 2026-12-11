import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useStore } from "../lib/store";
import type { Incident, Severity } from "../lib/types";
import { Card, Drawer, Empty, Sev, StatusChip, Chip, AppIcon } from "../components/ui";
import { ago, fmtTime, sevRank } from "../lib/format";
import { ExecutionDrawer } from "./Observability";

const RUNBOOKS: Record<string, string[]> = {
  AUTH_EXPIRED: ["Open Integrations and re-authenticate the application (OAuth refresh token was revoked or expired).", "Retry the failed executions — Cobalt replays the original trigger payload.", "If it recurs, check the app's token lifetime and enable proactive refresh in the connection settings."],
  HTTP_429: ["The downstream API is rate limiting. Check the agent's concurrency and reduce the trigger fan-out.", "Enable exponential backoff on the node (maximum attempts ≥ 5) so Cobalt retries automatically.", "Ask the vendor for a higher quota if the volume is legitimate."],
  SCHEMA_DRIFT: ["A field was renamed or removed upstream. Open the execution's input/output to see the new shape.", "Accept or correct the Mapping Agent's proposed field remap, then re-run.", "Add a schema contract test to the workflow so drift is caught in test before production."],
  SAP_PRICING_MISMATCH: ["Compare the Salesforce quote total with the SAP pricing condition on the execution trace.", "Decide whether the business rule in the transform node or the SAP condition record is wrong.", "Fix the mapping, retry, and notify Order Management via the Teams channel."],
  LLM_TIMEOUT: ["The model call exceeded the node timeout. Check prompt and context size in the node input.", "Switch the agent to a faster model tier or raise the timeout in Guardrails.", "Consider a fallback gateway (Bedrock / Vertex) if the provider is degraded."],
  PII_GUARDRAIL: ["Expected behaviour: the PII mask blocked a payload that still contained a raw identifier.", "Check which field leaked — usually a free-text notes field — and add it to the masking rules.", "No retry needed unless the business process is blocked."],
  SNOWFLAKE_WAREHOUSE_SUSPENDED: ["The target warehouse auto-suspended or hit its credit quota.", "Resume the warehouse or raise the quota, then retry the roll-up.", "Set the schedule to run inside the warehouse's active window."],
};

export default function Errors() {
  const s = useStore();
  const [params, setParams] = useSearchParams();
  const workflow = params.get("workflow") ?? "";
  const [status, setStatus] = useState<"open" | "acknowledged" | "resolved" | "all">("open");
  const [sev, setSev] = useState<Severity | "">("");
  const [sel, setSel] = useState<string | null>(null);
  const [exec, setExec] = useState<string | null>(null);
  const wfOf = (i: Incident) => s.executions.find((e) => i.executionIds.includes(e.id))?.workflowId;
  const list = useMemo(() => s.incidents.filter((i) => (status === "all" || i.status === status) && (!sev || i.severity === sev) && (!workflow || wfOf(i) === workflow)).sort((a, b) => sevRank[b.severity] - sevRank[a.severity] || +new Date(b.lastSeen) - +new Date(a.lastSeen)), // eslint-disable-next-line react-hooks/exhaustive-deps
  [s.incidents, s.executions, status, sev, workflow]);
  const cnt = (st: Incident["status"]) => s.incidents.filter((i) => i.status === st).length;
  const inc = s.incidents.find((i) => i.id === sel);
  const execRec = s.executions.find((e) => e.id === exec);
  const byCode = useMemo(() => { const m = new Map<string, number>(); for (const i of s.incidents.filter((x) => x.status !== "resolved")) m.set(i.code, (m.get(i.code) ?? 0) + i.count); return [...m.entries()].sort((a, b) => b[1] - a[1]); }, [s.incidents]);
  const mttr = useMemo(() => { const r = s.incidents.filter((i) => i.resolvedAt); if (!r.length) return null; return r.reduce((x, i) => x + (+new Date(i.resolvedAt!) - +new Date(i.firstSeen)), 0) / r.length; }, [s.incidents]);

  return (
    <>
      <div className="page-h">
        <div><h1>Errors</h1><p>Failed executions grouped into incidents by workflow, error code and node. Acknowledge, assign, follow the runbook, retry, resolve. Alerts fire from the rules under Notifications.</p></div>
        <div className="actions">
          <div className="tchips">{(["open", "acknowledged", "resolved", "all"] as const).map((f) => <button key={f} className={`tchip ${status === f ? "on" : ""}`} onClick={() => setStatus(f)}>{f}{f !== "all" && <span className="mono" style={{ opacity: 0.7 }}> {cnt(f)}</span>}</button>)}</div>
          {workflow && <button className="tchip on" title="Clear workflow filter" onClick={() => { params.delete("workflow"); setParams(params, { replace: true }); }}>{s.workflows.find((w) => w.id === workflow)?.name ?? workflow} ✕</button>}
          <select value={sev} onChange={(e) => setSev(e.target.value as Severity | "")} style={{ width: 130 }}><option value="">Any severity</option><option value="critical">critical</option><option value="high">high</option><option value="medium">medium</option><option value="low">low</option></select>
        </div>
      </div>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Card><div className="kpi"><span className="l">Open</span><span className="v" style={{ color: cnt("open") ? "var(--bad)" : undefined }}>{cnt("open")}</span><span className="d">{s.incidents.filter((i) => i.status === "open" && i.severity === "critical").length} critical</span></div></Card>
        <Card><div className="kpi"><span className="l">Acknowledged</span><span className="v">{cnt("acknowledged")}</span><span className="d">being worked</span></div></Card>
        <Card><div className="kpi"><span className="l">Mean time to resolve</span><span className="v">{mttr == null ? "—" : `${(mttr / 3_600_000).toFixed(1)}h`}</span><span className="d">resolved incidents</span></div></Card>
        <Card><div className="kpi"><span className="l">Top error code</span><span className="v" style={{ fontSize: 16 }}>{byCode[0]?.[0] ?? "—"}</span><span className="d">{byCode[0] ? `${byCode[0][1]} failed executions` : "none open"}</span></div></Card>
      </div>
      <Card className="pad0">
        <table className="tbl">
          <thead><tr><th>Severity</th><th>Incident</th><th>Agent</th><th>Occurrences</th><th>First seen</th><th>Last seen</th><th>Status</th><th>Assignee</th></tr></thead>
          <tbody>{list.map((i) => (
            <tr key={i.id} className="row" onClick={() => setSel(i.id)}>
              <td><Sev sev={i.severity} /></td>
              <td><div className="name">{i.workflowName}</div><div className="mono" style={{ color: "var(--bad)" }}>{i.code}</div><div className="hint" style={{ maxWidth: 420, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{i.message}</div></td>
              <td>{s.agentName(i.agentId) ?? <span className="hint">—</span>}</td>
              <td className="mono">{i.count}×</td><td className="mono">{ago(i.firstSeen)}</td><td className="mono">{ago(i.lastSeen)}</td>
              <td><StatusChip status={i.status} /></td><td>{i.assignee || <span className="hint">unassigned</span>}</td>
            </tr>
          ))}</tbody>
        </table>
        {list.length === 0 && <Empty title={status === "open" ? "No open incidents" : "Nothing here"} hint="Failures in the selected environment are grouped here automatically." />}
      </Card>
      {inc && <IncidentDrawer inc={inc} onClose={() => setSel(null)} onOpenExec={(id) => setExec(id)} />}
      {execRec && <ExecutionDrawer exec={execRec} onClose={() => setExec(null)} />}
    </>
  );
}

function IncidentDrawer({ inc, onClose, onOpenExec }: { inc: Incident; onClose: () => void; onOpenExec: (id: string) => void }) {
  const s = useStore();
  const [notes, setNotes] = useState(inc.notes ?? "");
  const [assignee, setAssignee] = useState(inc.assignee ?? "");
  const execs = s.executions.filter((e) => inc.executionIds.includes(e.id));
  const steps = RUNBOOKS[inc.code] ?? ["Open the latest execution and read the failing node's error and input.", "Fix the cause (mapping, auth, quota) and retry.", "Resolve the incident and leave a note for the next engineer."];
  const deliveries = s.deliveries.filter((d) => d.incidentId === inc.id);
  const retryAll = async () => { let n = 0; for (const e of execs.slice(0, 5)) { try { await s.retryExecution(e); n++; } catch (err) { s.toast(err instanceof Error ? err.message : String(err), "bad"); break; } } if (n) s.toast(`Retried ${n} execution${n === 1 ? "" : "s"}`, "ok"); };
  const set = (p: Partial<Incident>) => s.updateIncident(inc.id, p);
  return (
    <Drawer title={<span style={{ display: "flex", gap: 8, alignItems: "center" }}><Sev sev={inc.severity} /> {inc.workflowName}</span>} onClose={onClose} width={620} actions={<>
      {inc.status === "open" && <button className="btn sm" onClick={() => set({ status: "acknowledged", acknowledgedAt: new Date().toISOString() })}>Acknowledge</button>}
      {inc.status !== "resolved" && <button className="btn sm primary" onClick={() => set({ status: "resolved", resolvedAt: new Date().toISOString() })}>Resolve</button>}
      {inc.status === "resolved" && <button className="btn sm" onClick={() => set({ status: "open", resolvedAt: undefined })}>Reopen</button>}
    </>}>
      <div className="banner" style={{ borderColor: "rgba(241,109,109,.4)", background: "rgba(241,109,109,.08)" }}><b className="mono">{inc.code}</b>&nbsp;{inc.message}</div>
      <dl className="kv">
        <dt>Status</dt><dd><StatusChip status={inc.status} /></dd><dt>Agent</dt><dd>{s.agentName(inc.agentId) ?? "—"}</dd><dt>Failing node</dt><dd>{inc.nodeName ?? "—"}</dd>
        <dt>Occurrences</dt><dd>{inc.count} ({execs.length} in current view)</dd><dt>First seen</dt><dd>{fmtTime(inc.firstSeen)}</dd><dt>Last seen</dt><dd>{fmtTime(inc.lastSeen)}</dd>
        {inc.acknowledgedAt && <><dt>Acknowledged</dt><dd>{fmtTime(inc.acknowledgedAt)}</dd></>}{inc.resolvedAt && <><dt>Resolved</dt><dd>{fmtTime(inc.resolvedAt)}</dd></>}
        <dt>Alerts sent</dt><dd>{deliveries.length ? deliveries.map((d) => <Chip key={d.id} tone={d.status === "failed" ? "bad" : d.status === "simulated" ? "neutral" : "good"}>{d.channelName}</Chip>) : <span className="hint">none yet — <Link to="/notifications">rules</Link></span>}</dd>
      </dl>
      <div className="row2" style={{ marginTop: 14 }}>
        <div><label className="lbl">Assignee</label><input value={assignee} onChange={(e) => setAssignee(e.target.value)} onBlur={() => set({ assignee })} placeholder="name or team" /></div>
        <div><label className="lbl">Severity</label><select value={inc.severity} onChange={(e) => set({ severity: e.target.value as Severity })}><option value="critical">critical</option><option value="high">high</option><option value="medium">medium</option><option value="low">low</option></select></div>
      </div>
      <label className="lbl" style={{ marginTop: 10 }}>Notes</label><textarea value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => set({ notes })} placeholder="What you found, what you changed…" style={{ fontFamily: "var(--body)", minHeight: 70 }} />
      <h3 style={{ marginTop: 18, fontSize: 13 }}>Runbook · {inc.code}</h3>
      <ol style={{ margin: "6px 0 0 18px", padding: 0, color: "var(--mut)", fontSize: 13 }}>{steps.map((t, i) => <li key={i} style={{ marginBottom: 4 }}>{t}</li>)}</ol>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 18 }}><h3 style={{ margin: 0, fontSize: 13 }}>Linked executions</h3><button className="btn sm" onClick={() => void retryAll()}>↻ Retry latest {Math.min(5, execs.length)}</button></div>
      <table className="tbl"><tbody>{execs.slice(0, 20).map((e) => <tr key={e.id} className="row" onClick={() => onOpenExec(e.id)}><td style={{ width: 30 }}><AppIcon slug={e.app.slug} name={e.app.name} size={20} /></td><td className="mono">{e.id}</td><td><StatusChip status={e.status} /></td><td className="mono">{e.environment}</td><td className="mono">{ago(e.createdAt)}</td></tr>)}</tbody></table>
    </Drawer>
  );
}
