import { useMemo, useState } from "react";
import { Mail, MessageSquare, Webhook, Users, Plus, Trash2, Send } from "lucide-react";
import { useStore } from "../lib/store";
import type { Channel, ChannelType, Rule, Severity } from "../lib/types";
import { Card, Chip, Drawer, Empty, Field, JsonView, Toggle, Sev } from "../components/ui";
import { ago, fmtTime, uid } from "../lib/format";
import { TEMPLATE_VARS, previewPayload, mailtoHref, type AlertContext } from "../lib/notify";

const TYPES: { id: ChannelType; label: string; icon: JSX.Element; hint: string }[] = [
  { id: "email", label: "Email", icon: <Mail size={16} />, hint: "Sent through your relay (SendGrid, SES, Resend, Power Automate…) or opened in the mail client." },
  { id: "slack", label: "Slack", icon: <MessageSquare size={16} />, hint: "Incoming webhook. Posts a Block Kit message." },
  { id: "teams", label: "Microsoft Teams", icon: <Users size={16} />, hint: "Workflows / incoming webhook URL. Posts an Adaptive Card." },
  { id: "webhook", label: "Custom platform", icon: <Webhook size={16} />, hint: "Any HTTPS endpoint — PagerDuty, Opsgenie, ServiceNow, Jira, your own API. Body is a template." },
];
const ICON: Record<ChannelType, JSX.Element> = Object.fromEntries(TYPES.map((t) => [t.id, t.icon])) as Record<ChannelType, JSX.Element>;

export default function Notifications() {
  const s = useStore();
  const [tab, setTab] = useState<"channels" | "rules" | "log">("channels");
  const [editCh, setEditCh] = useState<Channel | null>(null);
  const [editRule, setEditRule] = useState<Rule | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const sample = useMemo<AlertContext | null>(() => { const inc = s.incidents[0]; if (!inc) return null; const exec = s.executions.find((e) => inc.executionIds.includes(e.id)); return { incident: inc, execution: exec, agentName: s.agentName(inc.agentId), orgName: s.settings.orgName, consoleUrl: location.href.split("#")[0] + "#/errors" }; }, [s.incidents, s.executions, s.settings.orgName, s.agentName]);
  const newChannel = (type: ChannelType): Channel => ({ id: uid("ch"), type, name: TYPES.find((t) => t.id === type)!.label, enabled: true, config: type === "email" ? { to: "", from: "alerts@example.com", relayUrl: "" } : type === "webhook" ? { url: "", method: "POST", headers: '{"Content-Type":"application/json"}', bodyTemplate: '{\n  "summary": "{{incident.code}} in {{incident.workflowName}}",\n  "severity": "{{incident.severity}}",\n  "count": "{{incident.count}}",\n  "link": "{{consoleUrl}}"\n}' } : { webhookUrl: "" } });
  const test = async (ch: Channel) => { if (!sample) { s.toast("No incident to use as a sample yet", "warn"); return; } setTesting(ch.id); try { const d = await s.testChannel(ch); s.toast(d.status === "sent" ? `Sent to ${ch.name}` : d.status === "simulated" ? `Simulated send to ${ch.name} (enable live sends in Settings)` : `Failed: ${d.detail}`, d.status === "failed" ? "bad" : "ok"); } finally { setTesting(null); } };

  return (
    <>
      <div className="page-h">
        <div><h1>Notifications</h1><p>Route incidents to the people and systems that fix them. Channels are destinations; rules decide which failures go where and how often.</p></div>
        <div className="tchips">{(["channels", "rules", "log"] as const).map((t) => <button key={t} className={`tchip ${tab === t ? "on" : ""}`} onClick={() => setTab(t)}>{t === "log" ? `Delivery log (${s.deliveries.length})` : t === "rules" ? `Rules (${s.rules.length})` : `Channels (${s.channels.length})`}</button>)}</div>
      </div>
      {!s.settings.liveSends && <div className="banner info">Live sends are <b>off</b>: every delivery is recorded as <i>simulated</i> with the exact payload that would be posted. Turn them on in Settings once webhook URLs are real.</div>}

      {tab === "channels" && <>
        <div className="grid g2">
          {s.channels.map((ch) => (
            <Card key={ch.id}>
              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <span className="appicon" style={{ width: 34, height: 34, background: ch.type === "slack" ? "#4A154B" : ch.type === "teams" ? "#4B53BC" : ch.type === "email" ? "var(--c-data)" : "var(--c-int)" }}>{ICON[ch.type]}</span>
                <div style={{ flex: 1 }}><div style={{ fontWeight: 700, fontFamily: "var(--disp)" }}>{ch.name}</div><div className="hint mono">{ch.type === "email" ? ch.config.to || "no recipients" : (ch.config.webhookUrl || ch.config.url || "no endpoint").replace(/^(https?:\/\/[^/]+).*$/, "$1/…")}</div></div>
                <Toggle on={ch.enabled} onChange={(v) => s.saveChannel({ ...ch, enabled: v })} />
              </div>
              <div className="hint" style={{ marginTop: 10 }}>{ch.lastDeliveryAt ? <>Last delivery {ago(ch.lastDeliveryAt)} · <Chip tone={ch.lastStatus === "failed" ? "bad" : ch.lastStatus === "simulated" ? "neutral" : "good"}>{ch.lastStatus}</Chip></> : "No deliveries yet"} · used by {s.rules.filter((r) => r.channels.includes(ch.id)).length} rule(s)</div>
              <div className="actions" style={{ marginTop: 10 }}>
                <button className="btn sm" onClick={() => setEditCh(ch)}>Configure</button>
                <button className="btn sm" disabled={testing === ch.id} onClick={() => void test(ch)}><Send size={12} /> {testing === ch.id ? "Sending…" : "Send test"}</button>
                {ch.type === "email" && sample && <a className="btn sm ghost" href={mailtoHref(ch, sample)}>Open in mail client</a>}
                <button className="btn sm ghost danger" onClick={() => { if (confirm(`Delete channel ${ch.name}?`)) s.deleteChannel(ch.id); }}><Trash2 size={12} /></button>
              </div>
            </Card>
          ))}
          <Card title="Add a channel">
            <div className="pick" style={{ gridTemplateColumns: "1fr" }}>{TYPES.map((t) => <button key={t.id} onClick={() => setEditCh(newChannel(t.id))}><span className="appicon" style={{ width: 28, height: 28, background: "var(--panel3)", color: "var(--text)" }}>{t.icon}</span><span><b>{t.label}</b><br /><span className="hint">{t.hint}</span></span><Plus size={14} /></button>)}</div>
          </Card>
        </div>
      </>}

      {tab === "rules" && <>
        <div className="actions" style={{ marginBottom: 12 }}><button className="btn primary" onClick={() => setEditRule({ id: uid("rl"), name: "", enabled: true, statuses: ["ERRORED", "TIMED_OUT"], minSeverity: "medium", agents: [], workflows: [], channels: [], cooldownMin: 30 })}><Plus size={14} /> New rule</button></div>
        <Card className="pad0">
          <table className="tbl"><thead><tr><th>Rule</th><th>Fires when</th><th>Scope</th><th>Channels</th><th>Cooldown</th><th>Last fired</th><th></th></tr></thead><tbody>
            {s.rules.map((r) => (
              <tr key={r.id} className="row" onClick={() => setEditRule(r)}>
                <td><div className="name">{r.name}</div>{!r.enabled && <Chip tone="neutral">disabled</Chip>}</td>
                <td className="mono">{r.statuses.join(" | ")} · ≥ <Sev sev={r.minSeverity} />{r.errorRateAbovePct != null && <><br />or error rate &gt; {r.errorRateAbovePct}% / 1h</>}</td>
                <td className="hint">{r.agents.length ? r.agents.map((id) => s.agentName(id) ?? id).join(", ") : "all agents"}{r.workflows.length ? ` · ${r.workflows.length} workflow(s)` : ""}</td>
                <td>{r.channels.map((id) => { const ch = s.channels.find((c) => c.id === id); return ch ? <Chip key={id} tone={ch.enabled ? "info" : "neutral"}>{ch.name}</Chip> : null; })}</td>
                <td className="mono">{r.cooldownMin}m</td><td className="mono">{ago(r.lastFiredAt)}</td>
                <td><Toggle on={r.enabled} onChange={(v) => s.saveRule({ ...r, enabled: v })} /></td>
              </tr>
            ))}
          </tbody></table>
          {s.rules.length === 0 && <Empty title="No rules" hint="Without rules, incidents are recorded but nobody is told." />}
        </Card>
      </>}

      {tab === "log" && <Card className="pad0">
        <div style={{ display: "flex", justifyContent: "flex-end", padding: 10 }}><button className="btn sm" onClick={s.clearDeliveries}>Clear log</button></div>
        <table className="tbl"><thead><tr><th>When</th><th>Channel</th><th>Rule</th><th>Incident</th><th>Status</th><th>Detail</th></tr></thead><tbody>
          {s.deliveries.map((d) => <tr key={d.id}><td className="mono" title={fmtTime(d.ts)}>{ago(d.ts)}</td><td>{d.channelName}</td><td className="hint">{d.ruleName ?? "manual test"}</td><td className="mono">{d.incidentId}</td><td><Chip tone={d.status === "failed" ? "bad" : d.status === "simulated" ? "neutral" : "good"} dot>{d.status}</Chip></td><td className="hint" style={{ maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.detail}</td></tr>)}
        </tbody></table>
        {s.deliveries.length === 0 && <Empty title="No deliveries yet" hint="Rules fire when new incidents appear, or use “Send test” on a channel." />}
      </Card>}

      {editCh && <ChannelEditor ch={editCh} sample={sample} onClose={() => setEditCh(null)} />}
      {editRule && <RuleEditor rule={editRule} onClose={() => setEditRule(null)} />}
    </>
  );
}

function ChannelEditor({ ch: init, sample, onClose }: { ch: Channel; sample: AlertContext | null; onClose: () => void }) {
  const s = useStore();
  const [ch, setCh] = useState(init);
  const cfg = (k: string, v: string) => setCh((c) => ({ ...c, config: { ...c.config, [k]: v } }));
  const preview = useMemo(() => (sample ? previewPayload(ch, sample) : null), [ch, sample]);
  return (
    <Drawer title={`${TYPES.find((t) => t.id === ch.type)?.label} channel`} onClose={onClose} width={640} actions={<button className="btn sm primary" onClick={() => { s.saveChannel(ch); onClose(); }}>Save channel</button>}>
      <div className="form">
        <div className="row2"><Field label="Name"><input value={ch.name} onChange={(e) => setCh({ ...ch, name: e.target.value })} /></Field><Field label="Enabled"><Toggle on={ch.enabled} onChange={(v) => setCh({ ...ch, enabled: v })} /></Field></div>
        {ch.type === "email" && <>
          <Field label="Recipients" hint="Comma-separated."><input value={ch.config.to ?? ""} onChange={(e) => cfg("to", e.target.value)} placeholder="integration-oncall@yourbank.com" /></Field>
          <div className="row2"><Field label="From"><input value={ch.config.from ?? ""} onChange={(e) => cfg("from", e.target.value)} /></Field><Field label="Subject prefix"><input value={ch.config.subjectPrefix ?? ""} onChange={(e) => cfg("subjectPrefix", e.target.value)} placeholder="[Agent Ops]" /></Field></div>
          <Field label="Relay URL" hint="HTTPS endpoint that accepts {to, from, subject, text, html} as JSON and sends the mail (a Cobalt workflow, Power Automate flow, or your own function). Leave blank to fall back to the mail client via mailto:."><input value={ch.config.relayUrl ?? ""} onChange={(e) => cfg("relayUrl", e.target.value)} placeholder="https://hooks.yourbank.com/send-mail" /></Field>
          <Field label="Relay auth header (optional)"><input value={ch.config.authHeader ?? ""} onChange={(e) => cfg("authHeader", e.target.value)} placeholder="Bearer …" type="password" autoComplete="off" /></Field>
        </>}
        {(ch.type === "slack" || ch.type === "teams") && <Field label="Incoming webhook URL" hint={ch.type === "slack" ? "Slack → Apps → Incoming Webhooks → Add to channel." : "Teams channel → Workflows → “Post to a channel when a webhook request is received”."}><input value={ch.config.webhookUrl ?? ""} onChange={(e) => cfg("webhookUrl", e.target.value)} placeholder={ch.type === "slack" ? "https://hooks.slack.com/services/…" : "https://prod-xx.westus.logic.azure.com:443/workflows/…"} /></Field>}
        {ch.type === "webhook" && <>
          <div className="row2" style={{ gridTemplateColumns: "1fr 120px" }}><Field label="Endpoint URL"><input value={ch.config.url ?? ""} onChange={(e) => cfg("url", e.target.value)} placeholder="https://events.pagerduty.com/v2/enqueue" /></Field><Field label="Method"><select value={ch.config.method ?? "POST"} onChange={(e) => cfg("method", e.target.value)}><option>POST</option><option>PUT</option></select></Field></div>
          <Field label="Headers (JSON)"><textarea className="mono" value={ch.config.headers ?? ""} onChange={(e) => cfg("headers", e.target.value)} style={{ minHeight: 60 }} /></Field>
          <Field label="Body template" hint="JSON or text. Variables are substituted before sending."><textarea className="mono" value={ch.config.bodyTemplate ?? ""} onChange={(e) => cfg("bodyTemplate", e.target.value)} style={{ minHeight: 140 }} /></Field>
          <details><summary className="hint" style={{ cursor: "pointer" }}>Available variables</summary><div className="mono" style={{ fontSize: 11.5, columns: 2, marginTop: 6 }}>{TEMPLATE_VARS.map((v) => <div key={v}>{`{{${v}}}`}</div>)}</div></details>
        </>}
        <h3 style={{ fontSize: 13, margin: "6px 0 0" }}>Payload preview {sample ? <span className="hint">· using incident {sample.incident.id}</span> : <span className="hint">· no incident available yet</span>}</h3>
        {preview !== null && <JsonView data={preview} />}
      </div>
    </Drawer>
  );
}

function RuleEditor({ rule: init, onClose }: { rule: Rule; onClose: () => void }) {
  const s = useStore();
  const [r, setR] = useState(init);
  const tog = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <Drawer title={init.name ? `Rule · ${init.name}` : "New rule"} onClose={onClose} width={600} actions={<>{s.rules.some((x) => x.id === r.id) && <button className="btn sm danger" onClick={() => { s.deleteRule(r.id); onClose(); }}>Delete</button>}<button className="btn sm primary" disabled={!r.name || !r.channels.length} onClick={() => { s.saveRule(r); onClose(); }}>Save rule</button></>}>
      <div className="form">
        <Field label="Rule name"><input value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} placeholder="Page on-call for critical failures" autoFocus /></Field>
        <Field label="Execution statuses"><div className="pick">{(["ERRORED", "TIMED_OUT", "STOPPED"] as const).map((st) => <button key={st} className={r.statuses.includes(st) ? "on" : ""} onClick={() => setR({ ...r, statuses: tog(r.statuses, st) as Rule["statuses"] })}>{st}</button>)}</div></Field>
        <div className="row2">
          <Field label="Minimum severity"><select value={r.minSeverity} onChange={(e) => setR({ ...r, minSeverity: e.target.value as Severity })}><option value="low">low</option><option value="medium">medium</option><option value="high">high</option><option value="critical">critical</option></select></Field>
          <Field label="Cooldown (minutes)" hint="Same incident won't re-alert within this window."><input type="number" min={0} value={r.cooldownMin} onChange={(e) => setR({ ...r, cooldownMin: Number(e.target.value) })} /></Field>
        </div>
        <Field label="Also fire when error rate exceeds (%, last hour)" hint="Leave blank to alert on individual incidents only."><input type="number" min={0} max={100} value={r.errorRateAbovePct ?? ""} onChange={(e) => setR({ ...r, errorRateAbovePct: e.target.value === "" ? undefined : Number(e.target.value) })} /></Field>
        <Field label="Agents" hint="None selected = every agent."><div className="pick">{s.agents.map((a) => <button key={a.id} className={r.agents.includes(a.id) ? "on" : ""} onClick={() => setR({ ...r, agents: tog(r.agents, a.id) })}>{a.name}</button>)}</div></Field>
        <Field label="Workflows" hint="None selected = every workflow."><div className="pick">{s.workflows.map((w) => <button key={w.id} className={r.workflows.includes(w.id) ? "on" : ""} onClick={() => setR({ ...r, workflows: tog(r.workflows, w.id) })}>{w.name}</button>)}</div></Field>
        <Field label="Deliver to"><div className="pick">{s.channels.map((c) => <button key={c.id} className={r.channels.includes(c.id) ? "on" : ""} onClick={() => setR({ ...r, channels: tog(r.channels, c.id) })}>{ICON[c.type]}<span style={{ flex: 1 }}>{c.name}</span>{!c.enabled && <Chip tone="neutral">disabled</Chip>}</button>)}</div></Field>
        <Toggle on={r.enabled} onChange={(v) => setR({ ...r, enabled: v })} label="Rule enabled" />
      </div>
    </Drawer>
  );
}
