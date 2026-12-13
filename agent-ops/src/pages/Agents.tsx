import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Bot, Copy, Pause, Play, Trash2, Wand2 } from "lucide-react";
import { useStore } from "../lib/store";
import type { Agent, Gateway } from "../lib/types";
import { AppIcon, Card, Chip, Drawer, Field, StatusChip, Toggle, JsonView } from "../components/ui";
import { ago, fmtMs, pct, uid } from "../lib/format";

const GATEWAYS: { id: Gateway; label: string; hint: string; models: string[] }[] = [
  { id: "managed", label: "Refold-managed", hint: "Default provider account run by Refold. No keys to manage.", models: ["refold-default"] },
  { id: "openrouter", label: "OpenRouter", hint: "Bring your own OpenRouter key; any routed model.", models: ["anthropic/claude-sonnet-4.5", "openai/gpt-4.1", "google/gemini-2.5-pro", "meta-llama/llama-3.3-70b"] },
  { id: "bedrock", label: "Amazon Bedrock", hint: "Inference inside your AWS account and VPC.", models: ["anthropic.claude-sonnet", "anthropic.claude-haiku", "amazon.nova-pro"] },
  { id: "vertex", label: "Google Vertex AI", hint: "Inference inside your GCP project.", models: ["gemini-2.5-pro", "gemini-2.5-flash", "claude-sonnet@vertex"] },
];
const EVENTS = ["salesforce.case.created", "salesforce.opportunity.closed_won", "workday.hire.completed", "servicenow.incident.updated", "sap.sales_order.blocked", "fis.kyc.status_changed", "custom.webhook"];

const blank = (): Agent => ({ id: uid("ag"), name: "", description: "", status: "draft", owner: "", systemPrompt: "", trigger: { source: "Event", event: EVENTS[0] }, workflows: [], apps: [], model: { gateway: "managed", model: "refold-default", temperature: 0.2 }, guardrails: { maxAttempts: 3, timeoutSec: 90, approvalRequired: true, piiMasking: true, onFailure: "retry" }, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });

export default function Agents() {
  const s = useStore();
  const [params, setParams] = useSearchParams();
  const [edit, setEdit] = useState<Agent | null>(null);
  const [view, setView] = useState<Agent | null>(null);
  const [filter, setFilter] = useState<"all" | Agent["status"]>("all");
  useEffect(() => { if (params.get("new")) { setEdit(blank()); params.delete("new"); setParams(params, { replace: true }); } }, [params, setParams]);

  const list = s.agents.filter((a) => filter === "all" || a.status === filter);
  const stats = (a: Agent) => {
    const runs = s.executions.filter((e) => e.agentId === a.id);
    const done = runs.filter((e) => e.status !== "RUNNING");
    const ok = done.filter((e) => e.status === "COMPLETED").length;
    const avg = done.length ? done.reduce((x, e) => x + (e.durationMs ?? 0), 0) / done.length : 0;
    const tokens = runs.reduce((x, e) => x + e.nodes.reduce((y, n) => y + (n.tokens ?? 0), 0), 0);
    return { runs: runs.length, rate: pct(ok, done.length), avg, tokens, last: runs[0]?.createdAt };
  };

  return (
    <>
      <div className="page-h">
        <div><h1>Agents</h1><p>An agent is a trigger, the Cobalt workflows it runs, the applications it may touch, a model policy, and guardrails. Build one here, then watch it under Executions.</p></div>
        <div className="actions">
          <div className="tchips">{(["all", "active", "paused", "draft"] as const).map((f) => <button key={f} className={`tchip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>{f}</button>)}</div>
          <button className="btn primary" onClick={() => setEdit(blank())}><Wand2 size={14} /> New agent</button>
        </div>
      </div>
      <div className="grid g3">
        {list.map((a) => { const st = stats(a); return (
          <Card key={a.id}>
            <div style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer" }} onClick={() => setView(a)}>
              <span className="appicon" style={{ background: "linear-gradient(135deg,var(--c-ai),var(--c-int))", width: 36, height: 36 }}><Bot size={18} /></span>
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 700, fontFamily: "var(--disp)", fontSize: 14 }}>{a.name}</div><div className="hint" style={{ marginTop: 2, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{a.description}</div></div>
              <StatusChip status={a.status} />
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
              <Chip tone="info">{a.trigger.source}{a.trigger.event ? `: ${a.trigger.event}` : a.trigger.cron ? `: ${a.trigger.cron}` : ""}</Chip>
              <Chip tone="ai">{GATEWAYS.find((g) => g.id === a.model.gateway)?.label} · {a.model.model}</Chip>
              {a.guardrails.piiMasking && <Chip tone="good">PII masking</Chip>}{a.guardrails.approvalRequired && <Chip tone="warn">approval gate</Chip>}
            </div>
            <div style={{ display: "flex", gap: 6, marginTop: 10, alignItems: "center" }}>
              {a.apps.map((slug) => { const app = s.apps.find((x) => x.slug === slug); return <AppIcon key={slug} slug={slug} name={app?.name ?? slug} icon={app?.icon} size={22} />; })}
              <span className="hint" style={{ marginLeft: "auto" }}>{a.workflows.length} workflow{a.workflows.length === 1 ? "" : "s"}</span>
            </div>
            <div className="mono" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6, marginTop: 12, fontSize: 11.5, borderTop: "1px solid var(--line)", paddingTop: 10 }}>
              <span><span className="hint">runs</span><br />{st.runs}</span><span><span className="hint">success</span><br /><span style={{ color: st.rate < 90 ? "var(--bad)" : "var(--good)" }}>{st.runs ? `${st.rate.toFixed(0)}%` : "—"}</span></span><span><span className="hint">avg</span><br />{fmtMs(st.avg)}</span><span><span className="hint">last</span><br />{ago(st.last)}</span>
            </div>
            <div className="actions" style={{ marginTop: 10 }}>
              <button className="btn sm" onClick={() => setEdit({ ...a })}>Edit</button>
              <button className="btn sm" onClick={() => s.saveAgent({ ...a, status: a.status === "active" ? "paused" : "active", updatedAt: new Date().toISOString() })}>{a.status === "active" ? <><Pause size={12} /> Pause</> : <><Play size={12} /> Activate</>}</button>
              <button className="btn sm ghost" title="Duplicate" onClick={() => s.saveAgent({ ...a, id: uid("ag"), name: `${a.name} (copy)`, status: "draft", createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })}><Copy size={12} /></button>
              <button className="btn sm ghost danger" title="Delete" onClick={() => { if (confirm(`Delete agent "${a.name}"? Its executions stay in the log.`)) s.deleteAgent(a.id); }}><Trash2 size={12} /></button>
            </div>
          </Card>
        ); })}
        {list.length === 0 && <Card><div className="empty"><b>No agents match</b>Create one with “New agent”.</div></Card>}
      </div>
      {edit && <Builder agent={edit} onClose={() => setEdit(null)} />}
      {view && !edit && <AgentDetail agent={view} onClose={() => setView(null)} onEdit={() => { setEdit({ ...view }); setView(null); }} />}
    </>
  );
}

function Builder({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const s = useStore();
  const [a, setA] = useState<Agent>(agent);
  const [step, setStep] = useState(0);
  const steps = ["Identity", "Trigger", "Workflows & apps", "Model", "Guardrails", "Review"];
  const up = (p: Partial<Agent>) => setA((x) => ({ ...x, ...p }));
  const gw = GATEWAYS.find((g) => g.id === a.model.gateway)!;
  const valid = [a.name.trim().length > 1, a.trigger.source === "Schedule" ? !!a.trigger.cron : !!a.trigger.event, a.workflows.length > 0, !!a.model.model, true, true];
  const save = (status?: Agent["status"]) => { s.saveAgent({ ...a, status: status ?? a.status, updatedAt: new Date().toISOString() }); s.toast(`Saved ${a.name}`, "ok"); onClose(); };
  const toggleIn = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const suggestApps = useMemo(() => new Set(a.workflows.map((id) => s.workflows.find((w) => w.id === id)?.slug).filter(Boolean) as string[]), [a.workflows, s.workflows]);

  return (
    <Drawer title={agent.name ? `Edit · ${agent.name}` : "New agent"} onClose={onClose} actions={<><button className="btn sm" onClick={() => save("draft")}>Save draft</button><button className="btn sm primary" disabled={!valid.slice(0, 4).every(Boolean)} onClick={() => save("active")}>Save & activate</button></>}>
      <div className="stepper">{steps.map((t, i) => <span key={t} className={i === step ? "on" : i < step ? "done" : ""} onClick={() => setStep(i)} style={{ cursor: "pointer" }}>{i + 1}. {t}</span>)}</div>
      {step === 0 && <div className="form">
        <Field label="Agent name"><input value={a.name} onChange={(e) => up({ name: e.target.value })} placeholder="Dispute Intake Agent" autoFocus /></Field>
        <Field label="What it does" hint="Shown on the card and in alerts."><textarea value={a.description} onChange={(e) => up({ description: e.target.value })} style={{ fontFamily: "var(--body)" }} /></Field>
        <div className="row2"><Field label="Owner"><input value={a.owner} onChange={(e) => up({ owner: e.target.value })} placeholder="Team or person" /></Field><Field label="Status"><select value={a.status} onChange={(e) => up({ status: e.target.value as Agent["status"] })}><option value="draft">draft</option><option value="active">active</option><option value="paused">paused</option></select></Field></div>
        <Field label="System prompt" hint="Instructions every model call in this agent inherits. Keep policy here, not in individual workflows."><textarea value={a.systemPrompt} onChange={(e) => up({ systemPrompt: e.target.value })} /></Field>
      </div>}
      {step === 1 && <div className="form">
        <Field label="Trigger source"><div className="pick">{(["Event", "Schedule", "API Call"] as const).map((t) => <button key={t} className={a.trigger.source === t ? "on" : ""} onClick={() => up({ trigger: { source: t, event: t === "Event" ? EVENTS[0] : undefined, cron: t === "Schedule" ? "0 */4 * * *" : undefined } })}>{t}</button>)}</div></Field>
        {a.trigger.source === "Event" && <Field label="Event" hint="Application events are delivered by Cobalt triggers; custom.webhook accepts any POST."><select value={a.trigger.event} onChange={(e) => up({ trigger: { ...a.trigger, event: e.target.value } })}>{EVENTS.map((e) => <option key={e}>{e}</option>)}</select></Field>}
        {a.trigger.source === "Schedule" && <Field label="Cron expression (UTC)" hint="e.g. 0 2 * * * = 02:00 daily · 0 */4 * * * = every 4 hours"><input className="mono" value={a.trigger.cron ?? ""} onChange={(e) => up({ trigger: { ...a.trigger, cron: e.target.value } })} /></Field>}
        {a.trigger.source === "API Call" && <div className="banner info" style={{ margin: 0 }}>Invoked on demand through <code>cobalt.executeWorkflow</code> or the Cobalt REST API. Useful for agents your own product calls.</div>}
      </div>}
      {step === 2 && <div className="form">
        <Field label="Workflows this agent runs" hint={`${s.workflows.filter((w) => w.published).length} published workflows available${s.settings.mode === "live" ? " from Cobalt" : " (demo)"}`}>
          <div className="pick">{s.workflows.map((w) => <button key={w.id} className={a.workflows.includes(w.id) ? "on" : ""} onClick={() => up({ workflows: toggleIn(a.workflows, w.id) })} disabled={!w.published} title={w.description}><span style={{ flex: 1 }}>{w.name}{!w.published && <span className="hint"> (draft)</span>}</span></button>)}</div>
        </Field>
        <Field label="Applications it may touch" hint="Highlighted apps are inferred from the chosen workflows. Unconnected apps must be connected under Integrations before activation.">
          <div className="pick">{s.apps.map((app) => <button key={app.slug} className={a.apps.includes(app.slug) ? "on" : ""} onClick={() => up({ apps: toggleIn(a.apps, app.slug) })} style={suggestApps.has(app.slug) && !a.apps.includes(app.slug) ? { borderStyle: "dashed", borderColor: "var(--c-int)" } : undefined}><AppIcon slug={app.slug} name={app.name} icon={app.icon} size={22} /><span style={{ flex: 1 }}>{app.name}</span>{!app.connected && <Chip tone="warn">not connected</Chip>}</button>)}</div>
        </Field>
      </div>}
      {step === 3 && <div className="form">
        <Field label="Model gateway" hint="Mirrors Cobalt's AI Gateway options: Refold-managed by default, or your own OpenRouter, Bedrock or Vertex account for in-VPC inference."><div className="pick">{GATEWAYS.map((g) => <button key={g.id} className={a.model.gateway === g.id ? "on" : ""} onClick={() => up({ model: { gateway: g.id, model: g.models[0], temperature: a.model.temperature } })}><span><b>{g.label}</b><br /><span className="hint">{g.hint}</span></span></button>)}</div></Field>
        <div className="row2"><Field label="Model"><select value={a.model.model} onChange={(e) => up({ model: { ...a.model, model: e.target.value } })}>{gw.models.map((m) => <option key={m}>{m}</option>)}</select></Field><Field label={`Temperature · ${a.model.temperature.toFixed(1)}`}><input type="range" min={0} max={1} step={0.1} value={a.model.temperature} onChange={(e) => up({ model: { ...a.model, temperature: Number(e.target.value) } })} /></Field></div>
      </div>}
      {step === 4 && <div className="form">
        <div className="row3">
          <Field label="Max attempts per node"><input type="number" min={1} max={10} value={a.guardrails.maxAttempts} onChange={(e) => up({ guardrails: { ...a.guardrails, maxAttempts: Number(e.target.value) } })} /></Field>
          <Field label="Timeout (seconds)"><input type="number" min={5} max={3600} value={a.guardrails.timeoutSec} onChange={(e) => up({ guardrails: { ...a.guardrails, timeoutSec: Number(e.target.value) } })} /></Field>
          <Field label="On failure"><select value={a.guardrails.onFailure} onChange={(e) => up({ guardrails: { ...a.guardrails, onFailure: e.target.value as Agent["guardrails"]["onFailure"] } })}><option value="retry">retry then alert</option><option value="stop">stop and alert</option><option value="fallback">hand off to a human</option></select></Field>
        </div>
        <Toggle on={a.guardrails.piiMasking} onChange={(v) => up({ guardrails: { ...a.guardrails, piiMasking: v } })} label={<span><b>PII masking before model calls</b> — PAN, SSN, account numbers are tokenised before any LLM node (OWASP LLM02 / GDPR Art. 32).</span>} />
        <Toggle on={a.guardrails.approvalRequired} onChange={(v) => up({ guardrails: { ...a.guardrails, approvalRequired: v } })} label={<span><b>Engineer approval for write-backs</b> — proposed mappings and repairs wait for a human before they run.</span>} />
      </div>}
      {step === 5 && <div className="form">
        <div className="banner ok" style={{ margin: 0 }}>{valid.slice(0, 4).every(Boolean) ? "Ready to activate." : "Missing: " + ["name", "trigger", "at least one workflow", "model"].filter((_, i) => !valid[i]).join(", ")}</div>
        <JsonView data={a} />
      </div>}
      <div className="actions" style={{ marginTop: 16, justifyContent: "space-between" }}>
        <button className="btn" disabled={step === 0} onClick={() => setStep(step - 1)}>‹ Back</button>
        {step < steps.length - 1 ? <button className="btn primary" disabled={!valid[step]} onClick={() => setStep(step + 1)}>Next ›</button> : <button className="btn primary" disabled={!valid.slice(0, 4).every(Boolean)} onClick={() => save("active")}>Save & activate</button>}
      </div>
    </Drawer>
  );
}

function AgentDetail({ agent: a, onClose, onEdit }: { agent: Agent; onClose: () => void; onEdit: () => void }) {
  const s = useStore();
  const runs = s.executions.filter((e) => e.agentId === a.id).slice(0, 12);
  return (
    <Drawer title={a.name} onClose={onClose} actions={<button className="btn sm" onClick={onEdit}>Edit</button>}>
      <p style={{ marginTop: 0, color: "var(--mut)" }}>{a.description}</p>
      <dl className="kv">
        <dt>Status</dt><dd><StatusChip status={a.status} /></dd><dt>Owner</dt><dd>{a.owner || "—"}</dd>
        <dt>Trigger</dt><dd>{a.trigger.source} {a.trigger.event ?? a.trigger.cron ?? ""}</dd>
        <dt>Workflows</dt><dd>{a.workflows.map((id) => s.workflows.find((w) => w.id === id)?.name ?? id).join(", ") || "—"}</dd>
        <dt>Applications</dt><dd>{a.apps.join(", ") || "—"}</dd>
        <dt>Model</dt><dd>{GATEWAYS.find((g) => g.id === a.model.gateway)?.label} · {a.model.model} · t={a.model.temperature}</dd>
        <dt>Guardrails</dt><dd>{a.guardrails.maxAttempts} attempts · {a.guardrails.timeoutSec}s timeout · {a.guardrails.onFailure}{a.guardrails.piiMasking ? " · PII masking" : ""}{a.guardrails.approvalRequired ? " · approval gate" : ""}</dd>
        <dt>Updated</dt><dd>{ago(a.updatedAt)}</dd>
      </dl>
      <h3 style={{ marginTop: 18, fontSize: 13 }}>System prompt</h3>
      <JsonView data={a.systemPrompt || "—"} />
      <h3 style={{ marginTop: 18, fontSize: 13 }}>Recent executions</h3>
      <table className="tbl"><tbody>{runs.map((e) => <tr key={e.id}><td className="name">{e.workflowName}</td><td><StatusChip status={e.status} /></td><td className="mono">{fmtMs(e.durationMs)}</td><td className="mono">{ago(e.createdAt)}</td></tr>)}{runs.length === 0 && <tr><td className="hint">No executions yet.</td></tr>}</tbody></table>
    </Drawer>
  );
}
