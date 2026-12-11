import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Agent, Channel, ConnectedApp, Delivery, ExecutionRecord, Incident, Rule, Settings, Workflow } from "./types";
import { DEMO_AGENTS, DEMO_APPS, DEMO_CHANNELS, DEMO_RULES, DEMO_WORKFLOWS, errorSeverity, generateExecutions } from "./mock";
import { fetchLive, retryLive } from "./cobaltClient";
import { dispatch, matchRules } from "./notify";
import { uid } from "./format";

const LS = "archway.agentops.";
function load<T>(k: string, fb: T): T { try { const v = localStorage.getItem(LS + k); return v ? (JSON.parse(v) as T) : fb; } catch { return fb; } }
function save(k: string, v: unknown) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch { /* storage unavailable */ } }

export const DEFAULT_SETTINGS: Settings = { mode: "demo", sessionToken: "", baseUrl: "https://api.gocobalt.io", environment: "production", theme: "dark", liveSends: false, retentionDays: 30, orgName: "Archway Demo Bank" };

export interface Toast { id: string; msg: string; tone?: "ok" | "bad" | "warn" }

interface Store {
  settings: Settings; setSettings: (p: Partial<Settings>) => void;
  loading: boolean; liveError?: string; refresh: () => Promise<void>; lastSync?: string;
  executions: ExecutionRecord[]; workflows: Workflow[]; apps: ConnectedApp[];
  agents: Agent[]; saveAgent: (a: Agent) => void; deleteAgent: (id: string) => void;
  incidents: Incident[]; updateIncident: (id: string, p: Partial<Incident>) => void;
  channels: Channel[]; saveChannel: (c: Channel) => void; deleteChannel: (id: string) => void;
  rules: Rule[]; saveRule: (r: Rule) => void; deleteRule: (id: string) => void;
  deliveries: Delivery[]; testChannel: (ch: Channel) => Promise<Delivery>; clearDeliveries: () => void;
  retryExecution: (e: ExecutionRecord) => Promise<void>; stopExecution: (id: string) => void;
  toggleAppDemo: (slug: string) => void;
  toasts: Toast[]; toast: (msg: string, tone?: Toast["tone"]) => void;
  agentName: (id?: string) => string | undefined;
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => { const s = useContext(Ctx); if (!s) throw new Error("StoreProvider missing"); return s; };

/** Group failed executions into incidents by (workflow, code, node). */
export function deriveIncidents(execs: ExecutionRecord[], prev: Incident[]): Incident[] {
  const map = new Map<string, Incident>();
  for (const e of execs) {
    if (!e.error) continue;
    const node = e.nodes.find((n) => n.node_id === e.error?.nodeId);
    const fp = `${e.workflowId}|${e.error.code ?? "ERR"}|${node?.node_name ?? ""}`;
    const cur = map.get(fp);
    if (cur) {
      cur.count++; cur.executionIds.push(e.id);
      if (e.createdAt > cur.lastSeen) cur.lastSeen = e.createdAt;
      if (e.createdAt < cur.firstSeen) cur.firstSeen = e.createdAt;
    } else {
      const old = prev.find((p) => p.fingerprint === fp);
      map.set(fp, {
        id: old?.id ?? `inc_${fp.replace(/[^a-z0-9]+/gi, "").slice(0, 18).toLowerCase()}`, fingerprint: fp, executionIds: [e.id], workflowName: e.workflowName, agentId: e.agentId,
        nodeName: node?.node_name, message: e.error.message, code: e.error.code ?? "ERR", severity: errorSeverity(e.error.code), count: 1, firstSeen: e.createdAt, lastSeen: e.createdAt,
        status: old?.status ?? "open", assignee: old?.assignee, notes: old?.notes, acknowledgedAt: old?.acknowledgedAt, resolvedAt: old?.resolvedAt,
      });
    }
  }
  // Re-open a resolved incident if a new failure arrives after resolution.
  for (const inc of map.values()) if (inc.status === "resolved" && inc.resolvedAt && inc.lastSeen > inc.resolvedAt) { inc.status = "open"; inc.resolvedAt = undefined; }
  return [...map.values()].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettingsState] = useState<Settings>(() => ({ ...DEFAULT_SETTINGS, ...load<Partial<Settings>>("settings", {}) }));
  const [agents, setAgents] = useState<Agent[]>(() => load("agents", DEMO_AGENTS));
  const [channels, setChannels] = useState<Channel[]>(() => load("channels", DEMO_CHANNELS));
  const [rules, setRules] = useState<Rule[]>(() => load("rules", DEMO_RULES));
  const [deliveries, setDeliveries] = useState<Delivery[]>(() => load("deliveries", []));
  const [incidentMeta, setIncidentMeta] = useState<Incident[]>(() => load("incidents", []));
  const [demoExecs, setDemoExecs] = useState<ExecutionRecord[]>(() => generateExecutions());
  const [demoApps, setDemoApps] = useState<ConnectedApp[]>(DEMO_APPS);
  const [live, setLive] = useState<{ apps: ConnectedApp[]; workflows: Workflow[]; executions: ExecutionRecord[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [liveError, setLiveError] = useState<string>();
  const [lastSync, setLastSync] = useState<string>();
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => save("settings", settings), [settings]);
  useEffect(() => save("agents", agents), [agents]);
  useEffect(() => save("channels", channels), [channels]);
  useEffect(() => save("rules", rules), [rules]);
  useEffect(() => save("deliveries", deliveries.slice(0, 300)), [deliveries]);
  useEffect(() => save("incidents", incidentMeta), [incidentMeta]);
  useEffect(() => { document.body.classList.toggle("light", settings.theme === "light"); }, [settings.theme]);

  const toast = useCallback((msg: string, tone?: Toast["tone"]) => {
    const id = uid("t"); setToasts((t) => [...t, { id, msg, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const isLive = settings.mode === "live" && !!settings.sessionToken;
  const refresh = useCallback(async () => {
    if (!isLive) { setLive(null); setLiveError(undefined); return; }
    setLoading(true); setLiveError(undefined);
    try { setLive(await fetchLive(settings)); setLastSync(new Date().toISOString()); }
    catch (e) { setLiveError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, [isLive, settings]);
  useEffect(() => { void refresh(); }, [refresh]);

  const executions = useMemo(() => (isLive && live ? live.executions : demoExecs).filter((e) => e.environment === settings.environment || settings.environment === "production" && !e.environment), [isLive, live, demoExecs, settings.environment]);
  const workflows = isLive && live ? live.workflows : DEMO_WORKFLOWS;
  const apps = isLive && live ? live.apps : demoApps;

  const incidents = useMemo(() => deriveIncidents(executions, incidentMeta), [executions, incidentMeta]);
  const agentName = useCallback((id?: string) => agents.find((a) => a.id === id)?.name, [agents]);

  // Rule engine: fire for incidents whose newest failure has not been alerted yet (per rule cooldown).
  const alerted = useRef<Set<string>>(new Set(load<string[]>("alerted", [])));
  useEffect(() => {
    const errorRate1h = (agentId?: string, wfId?: string) => {
      const cutoff = Date.now() - 3_600_000;
      const pool = executions.filter((e) => new Date(e.createdAt).getTime() > cutoff && (!agentId || e.agentId === agentId) && (!wfId || e.workflowId === wfId));
      const bad = pool.filter((e) => e.status === "ERRORED" || e.status === "TIMED_OUT").length;
      return pool.length ? (bad / pool.length) * 100 : 0;
    };
    const run = async () => {
      const consoleUrl = location.href.split("#")[0] + "#/errors";
      const newDeliveries: Delivery[] = [];
      const firedRules: Record<string, string> = {};
      for (const inc of incidents) {
        if (inc.status === "resolved") continue;
        const key = `${inc.fingerprint}|${inc.lastSeen}`;
        if (alerted.current.has(key)) continue;
        const exec = executions.find((e) => e.id === inc.executionIds[0]);
        for (const r of matchRules(rules, inc, exec, errorRate1h)) {
          const last = firedRules[r.id] ?? r.lastFiredAt;
          if (last && Date.now() - new Date(last).getTime() < r.cooldownMin * 60_000) continue;
          firedRules[r.id] = new Date().toISOString();
          for (const chId of r.channels) {
            const ch = channels.find((c) => c.id === chId);
            if (!ch?.enabled) continue;
            newDeliveries.push(await dispatch(ch, { execution: exec, incident: inc, agentName: agentName(inc.agentId), orgName: settings.orgName, consoleUrl }, r, settings));
          }
        }
        alerted.current.add(key);
      }
      if (newDeliveries.length) {
        setDeliveries((d) => [...newDeliveries, ...d].slice(0, 300));
        setRules((rs) => rs.map((r) => (firedRules[r.id] ? { ...r, lastFiredAt: firedRules[r.id] } : r)));
        setChannels((cs) => cs.map((c) => { const d = newDeliveries.find((x) => x.channelId === c.id); return d ? { ...c, lastDeliveryAt: d.ts, lastStatus: d.status } : c; }));
      }
      save("alerted", [...alerted.current].slice(-2000));
    };
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incidents]);

  const api: Store = {
    settings, setSettings: (p) => setSettingsState((s) => ({ ...s, ...p })),
    loading, liveError, refresh, lastSync,
    executions, workflows, apps,
    agents, saveAgent: (a) => setAgents((as) => (as.some((x) => x.id === a.id) ? as.map((x) => (x.id === a.id ? a : x)) : [a, ...as])), deleteAgent: (id) => setAgents((as) => as.filter((a) => a.id !== id)),
    incidents, updateIncident: (id, p) => setIncidentMeta((m) => { const inc = incidents.find((i) => i.id === id); if (!inc) return m; const next = { ...inc, ...p }; return [next, ...m.filter((x) => x.fingerprint !== inc.fingerprint)]; }),
    channels, saveChannel: (c) => setChannels((cs) => (cs.some((x) => x.id === c.id) ? cs.map((x) => (x.id === c.id ? c : x)) : [...cs, c])), deleteChannel: (id) => setChannels((cs) => cs.filter((c) => c.id !== id)),
    rules, saveRule: (r) => setRules((rs) => (rs.some((x) => x.id === r.id) ? rs.map((x) => (x.id === r.id ? r : x)) : [...rs, r])), deleteRule: (id) => setRules((rs) => rs.filter((r) => r.id !== id)),
    deliveries, clearDeliveries: () => setDeliveries([]),
    testChannel: async (ch) => {
      const inc = incidents[0] ?? { id: "inc_test", fingerprint: "test", executionIds: [], workflowName: "Test workflow", message: "Test alert from Archway Agent Ops", code: "TEST", severity: "low" as const, count: 1, firstSeen: new Date().toISOString(), lastSeen: new Date().toISOString(), status: "open" as const };
      const d = await dispatch(ch, { execution: executions.find((e) => e.id === inc.executionIds[0]), incident: inc, agentName: agentName(inc.agentId), orgName: settings.orgName, consoleUrl: location.href }, { id: "rl_test", name: "Manual test", enabled: true, statuses: [], minSeverity: "low", agents: [], workflows: [], channels: [ch.id], cooldownMin: 0 }, settings);
      setDeliveries((ds) => [d, ...ds]);
      setChannels((cs) => cs.map((c) => (c.id === ch.id ? { ...c, lastDeliveryAt: d.ts, lastStatus: d.status } : c)));
      return d;
    },
    retryExecution: async (e) => {
      if (isLive) { await retryLive(settings, e.workflowId, e.app.slug); toast(`Re-run requested for ${e.workflowName}`, "ok"); await refresh(); return; }
      const now = new Date();
      const nodes = e.nodes.map((n, i) => ({ ...n, node_status: "Success" as const, attempts_made: 1, error: undefined, duration_ms: n.duration_ms ?? 400 + i * 120, latest_output: { ok: true, retried: true }, started_at: new Date(now.getTime() + i * 300).toISOString() }));
      const dur = nodes.reduce((s, n) => s + (n.duration_ms ?? 0), 0);
      setDemoExecs((xs) => [{ ...e, id: uid("exe"), status: "COMPLETED", createdAt: now.toISOString(), finishedAt: new Date(now.getTime() + dur).toISOString(), durationMs: dur, completion: 100, error: undefined, nodes, source: "API Call" }, ...xs]);
      toast(`Retried ${e.workflowName} — completed in demo mode`, "ok");
    },
    stopExecution: (id) => { setDemoExecs((xs) => xs.map((x) => (x.id === id ? { ...x, status: "STOPPED", finishedAt: new Date().toISOString(), nodes: x.nodes.map((n) => (n.node_status === "Waiting" || n.node_status === "Ready" ? { ...n, node_status: "Stopped" } : n)) } : x))); toast("Execution stopped"); },
    toggleAppDemo: (slug) => setDemoApps((as) => as.map((a) => (a.slug === slug ? { ...a, connected: !a.connected, reauthRequired: false, connectedAt: a.connected ? undefined : new Date().toISOString() } : a))),
    toasts, toast, agentName,
  };
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
