// Archway canvas bridge: a compact health snapshot the canvas overlays on its
// architecture diagram. The canvas embeds agent-ops.html?bridge=1 in a hidden
// iframe and exchanges these messages over postMessage (works over file://).
import type { Agent, ConnectedApp, ExecutionRecord, Incident, Settings, Workflow } from "./types";
import { pct, quantile } from "./format";

export interface SnapshotApp { slug: string; name: string; connected: boolean; reauthRequired: boolean; runs24: number; failed24: number; openIncidents: number }
export interface SnapshotWorkflow {
  id: string; name: string; slug?: string; agentId?: string; agentName?: string; published: boolean;
  runs24: number; failed24: number; running: number; successRate: number; p95Ms: number; openIncidents: number; criticalIncidents: number;
  lastStatus?: string; lastError?: string; lastExecutionId?: string; lastFailedExecutionId?: string;
}
export interface SnapshotTraceNode { name: string; type: string; status: string; durationMs?: number; error?: string }
export interface SnapshotExecution { id: string; workflowId?: string; status: string; createdAt: string; durationMs?: number; error?: string; nodes: SnapshotTraceNode[] }
export interface HealthSnapshot {
  type: "archway:health"; generatedAt: string; mode: Settings["mode"]; environment: Settings["environment"]; orgName: string;
  totals: { runs24: number; failed24: number; successRate: number; openIncidents: number; activeAgents: number };
  apps: SnapshotApp[]; workflows: SnapshotWorkflow[];
  agents: { id: string; name: string; status: Agent["status"]; piiMasking: boolean; approvalRequired: boolean; gateway: string; model: string; apps: string[]; workflows: string[] }[];
  incidents: { id: string; workflowId?: string; code: string; severity: Incident["severity"]; count: number; status: Incident["status"]; message: string }[];
  executions: SnapshotExecution[];
}

export function buildSnapshot(x: { settings: Settings; apps: ConnectedApp[]; workflows: Workflow[]; executions: ExecutionRecord[]; incidents: Incident[]; agents: Agent[] }): HealthSnapshot {
  const now = Date.now();
  const last24 = x.executions.filter((e) => now - new Date(e.createdAt).getTime() < 86_400_000);
  const open = x.incidents.filter((i) => i.status !== "resolved");
  const agentName = (id?: string) => x.agents.find((a) => a.id === id)?.name;
  const wfIncidents = (wfId: string) => open.filter((i) => x.executions.some((e) => e.workflowId === wfId && i.executionIds.includes(e.id)));
  const workflows: SnapshotWorkflow[] = x.workflows.map((w) => {
    const all = x.executions.filter((e) => e.workflowId === w.id);
    const r = last24.filter((e) => e.workflowId === w.id);
    const done = r.filter((e) => e.status !== "RUNNING");
    const ok = done.filter((e) => e.status === "COMPLETED");
    const inc = wfIncidents(w.id);
    const lastFailed = all.find((e) => e.error);
    return {
      id: w.id, name: w.name, slug: w.slug, agentId: all[0]?.agentId, agentName: agentName(all[0]?.agentId), published: w.published,
      runs24: r.length, failed24: r.filter((e) => e.error).length, running: r.filter((e) => e.status === "RUNNING").length,
      successRate: done.length ? Math.round(pct(ok.length, done.length) * 10) / 10 : -1, p95Ms: Math.round(quantile(ok.map((e) => e.durationMs ?? 0).filter(Boolean), 0.95)),
      openIncidents: inc.length, criticalIncidents: inc.filter((i) => i.severity === "critical").length,
      lastStatus: all[0]?.status, lastError: lastFailed?.error?.message, lastExecutionId: all[0]?.id, lastFailedExecutionId: lastFailed?.id,
    };
  });
  const apps: SnapshotApp[] = x.apps.map((a) => {
    const r = last24.filter((e) => e.app.slug === a.slug);
    return { slug: a.slug, name: a.name, connected: a.connected, reauthRequired: !!a.reauthRequired, runs24: r.length, failed24: r.filter((e) => e.error).length, openIncidents: open.filter((i) => x.executions.some((e) => e.app.slug === a.slug && i.executionIds.includes(e.id))).length };
  });
  // Recent executions for replay: the latest run and the latest failure per workflow.
  const pick = new Map<string, ExecutionRecord>();
  for (const w of workflows) { for (const id of [w.lastExecutionId, w.lastFailedExecutionId]) { const e = id && x.executions.find((q) => q.id === id); if (e) pick.set(e.id, e); } }
  const executions: SnapshotExecution[] = [...pick.values()].map((e) => ({ id: e.id, workflowId: e.workflowId, status: e.status, createdAt: e.createdAt, durationMs: e.durationMs, error: e.error?.message, nodes: e.nodes.map((n) => ({ name: n.node_name, type: n.node_type, status: n.node_status, durationMs: n.duration_ms, error: n.error })) }));
  const done24 = last24.filter((e) => e.status !== "RUNNING");
  return {
    type: "archway:health", generatedAt: new Date().toISOString(), mode: x.settings.mode, environment: x.settings.environment, orgName: x.settings.orgName,
    totals: { runs24: last24.length, failed24: last24.filter((e) => e.error).length, successRate: Math.round(pct(done24.filter((e) => e.status === "COMPLETED").length, done24.length) * 10) / 10, openIncidents: open.length, activeAgents: x.agents.filter((a) => a.status === "active").length },
    apps, workflows,
    agents: x.agents.map((a) => ({ id: a.id, name: a.name, status: a.status, piiMasking: a.guardrails.piiMasking, approvalRequired: a.guardrails.approvalRequired, gateway: a.model.gateway, model: a.model.model, apps: a.apps, workflows: a.workflows })),
    incidents: open.map((i) => ({ id: i.id, workflowId: x.executions.find((e) => i.executionIds.includes(e.id))?.workflowId, code: i.code, severity: i.severity, count: i.count, status: i.status, message: i.message })),
    executions,
  };
}
