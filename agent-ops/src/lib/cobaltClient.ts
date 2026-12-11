// Thin adapter over the Cobalt (Refold) frontend SDK. Live mode maps SDK shapes into the console's
// normalized records so every page renders the same way in demo and live modes.
import { Cobalt } from "@cobaltio/cobalt-js";
import type { ConnectedApp, ExecutionRecord, NodeRun, Settings, Workflow } from "./types";

export function createClient(s: Settings) {
  const c = new Cobalt({ baseUrl: s.baseUrl || "https://api.gocobalt.io" });
  c.token = s.sessionToken;
  return c;
}

type SdkApp = Awaited<ReturnType<Cobalt["getApps"]>>[number];
type SdkExec = Awaited<ReturnType<Cobalt["getExecution"]>> & { nodes?: NodeRun[]; completion_percentage?: number; execution_source?: string; execution_type?: string; updatedAt?: string };

export function mapApp(a: SdkApp): ConnectedApp {
  return {
    slug: a.slug ?? a.type, name: a.name, category: a.tags?.[0] ?? "Application", icon: a.icon, connected: !!a.connected,
    reauthRequired: !!a.reauth_required, authType: a.auth_type,
  };
}

export function mapExecution(e: SdkExec): ExecutionRecord {
  const nodes = e.nodes ?? [];
  const failed = nodes.find((n) => n.node_status === "Errored" || n.node_status === "Timed_Out" || n.node_status === "Rejected");
  const finished = e.status === "RUNNING" || e.status === "STOPPING" ? undefined : e.updatedAt;
  const src = (e.execution_source as ExecutionRecord["source"]) ?? (e.trigger_application_event ? "Event" : "API Call");
  return {
    id: e._id, name: e.name, workflowId: e.associated_workflow?._id, workflowName: e.associated_workflow?.name ?? e.name,
    app: { name: e.associated_application?.name ?? "—", slug: (e.associated_application?.name ?? "app").toLowerCase().replace(/\s+/g, "-") },
    triggerApp: e.associated_trigger_application?.name, triggerEvent: e.trigger_application_event,
    status: e.status, source: src, type: (e.execution_type as ExecutionRecord["type"]) ?? "ASYNC", environment: e.environment,
    createdAt: e.createdAt, finishedAt: finished,
    durationMs: finished ? new Date(finished).getTime() - new Date(e.createdAt).getTime() : undefined,
    completion: e.completion_percentage, nodes,
    error: failed ? { message: failed.error ?? `${failed.node_name} ${failed.node_status.toLowerCase()}`, code: failed.node_status.toUpperCase(), nodeId: failed.node_id } : undefined,
  };
}

export async function fetchLive(s: Settings) {
  const c = createClient(s);
  const [apps, wfs, execs] = await Promise.all([c.getApps(), c.getWorkflows({ limit: 100 }), c.getExecutions({ limit: 100 })]);
  const executions = await Promise.all(
    execs.docs.slice(0, 40).map(async (e) => {
      try { return mapExecution((await c.getExecution(e._id)) as SdkExec); } catch { return mapExecution(e as SdkExec); }
    }),
  );
  const workflows: Workflow[] = wfs.docs.map((w) => ({ id: w._id, name: w.name, description: w.description, slug: w.slug, published: w.published, updatedAt: w.updatedAt }));
  return { apps: apps.map(mapApp), workflows, executions: executions.concat(execs.docs.slice(40).map((e) => mapExecution(e as SdkExec))) };
}

/** Re-runs a workflow. Available when the SDK build exposes executeWorkflow (v9+); older builds reject. */
export async function retryLive(s: Settings, workflowId: string, slug?: string) {
  const c = createClient(s) as unknown as { executeWorkflow?: (o: { worklfow: string; slug?: string; payload?: Record<string, unknown> }) => Promise<unknown> };
  if (typeof c.executeWorkflow !== "function") throw new Error("This Cobalt SDK build has no executeWorkflow. Retry from the Cobalt dashboard or upgrade @cobaltio/cobalt-js.");
  return c.executeWorkflow({ worklfow: workflowId, slug });
}
