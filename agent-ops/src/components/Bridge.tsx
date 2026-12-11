import { useEffect, useMemo, useRef } from "react";
import { useStore } from "../lib/store";
import { buildSnapshot } from "../lib/bridge";

/** Answers the Archway canvas: sends health snapshots and performs retries it asks for. */
export default function Bridge({ standalone = false }: { standalone?: boolean }) {
  const s = useStore();
  const snapshot = useMemo(() => buildSnapshot({ settings: s.settings, apps: s.apps, workflows: s.workflows, executions: s.executions, incidents: s.incidents, agents: s.agents }), [s.settings, s.apps, s.workflows, s.executions, s.incidents, s.agents]);
  const latest = useRef(snapshot); latest.current = snapshot;
  const peers = useRef(new Set<Window>());
  const send = (w: Window | null | undefined) => { try { w?.postMessage(latest.current, "*"); } catch { /* opaque origin or closed window */ } };

  useEffect(() => {
    if (window.parent && window.parent !== window) peers.current.add(window.parent);
    const onMsg = async (ev: MessageEvent) => {
      const m = ev.data; if (!m || typeof m !== "object") return;
      const src = ev.source as Window | null;
      if (m.type === "archway:hello") { if (src) peers.current.add(src); send(src); }
      if (m.type === "archway:retry" && typeof m.executionId === "string") {
        const e = s.executions.find((x) => x.id === m.executionId);
        let ok = false, message = "Execution not found";
        if (e) { try { await s.retryExecution(e); ok = true; message = `Re-run started for ${e.workflowName}`; } catch (err) { message = err instanceof Error ? err.message : String(err); } }
        try { src?.postMessage({ type: "archway:ack", action: "retry", ok, message, executionId: m.executionId }, "*"); } catch { /* ignore */ }
      }
      if (m.type === "archway:resolve" && typeof m.incidentId === "string") { s.updateIncident(m.incidentId, { status: "resolved", resolvedAt: new Date().toISOString() }); }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, [s]);

  // Push a fresh snapshot to every known peer whenever the data changes.
  useEffect(() => { peers.current.forEach((w) => send(w)); }, [snapshot]);

  if (!standalone) return null;
  return (
    <div style={{ padding: 20, fontFamily: "var(--body)", color: "var(--mut)", fontSize: 13 }}>
      <b style={{ color: "var(--text)" }}>Archway bridge</b> · {snapshot.mode} · {snapshot.workflows.length} workflows · {snapshot.totals.runs24} runs / 24h · {snapshot.totals.openIncidents} open incidents.
      <br />This frame feeds live health to the architecture canvas. Open <a href="agent-ops.html">agent-ops.html</a> for the console.
    </div>
  );
}
