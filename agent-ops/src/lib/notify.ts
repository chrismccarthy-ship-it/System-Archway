import type { Channel, Delivery, ExecutionRecord, Incident, Rule, Settings } from "./types";
import { sevRank, uid } from "./format";

export interface AlertContext { execution?: ExecutionRecord; incident: Incident; agentName?: string; orgName: string; consoleUrl: string }

const flat = (ctx: AlertContext): Record<string, string> => ({
  "incident.id": ctx.incident.id, "incident.fingerprint": ctx.incident.fingerprint, "incident.message": ctx.incident.message, "incident.code": ctx.incident.code,
  "incident.severity": ctx.incident.severity, "incident.count": String(ctx.incident.count), "incident.workflowName": ctx.incident.workflowName, "incident.nodeName": ctx.incident.nodeName ?? "",
  "execution.id": ctx.execution?.id ?? "", "execution.status": ctx.execution?.status ?? "", "execution.environment": ctx.execution?.environment ?? "", "execution.createdAt": ctx.execution?.createdAt ?? "",
  "agent.name": ctx.agentName ?? "", "org.name": ctx.orgName, "console.url": ctx.consoleUrl,
});

export const renderTemplate = (tpl: string, ctx: AlertContext) => {
  const vars = flat(ctx);
  return tpl.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k: string) => (vars[k] ?? "").replace(/"/g, '\\"'));
};

export const TEMPLATE_VARS = Object.keys(flat({ incident: { id: "", fingerprint: "", executionIds: [], workflowName: "", message: "", code: "", severity: "low", count: 0, firstSeen: "", lastSeen: "", status: "open" }, orgName: "", consoleUrl: "" }));

export function summary(ctx: AlertContext) {
  const i = ctx.incident;
  return `${i.severity.toUpperCase()} · ${i.workflowName}${ctx.agentName ? ` (${ctx.agentName})` : ""}: ${i.message}`;
}

function slackPayload(ctx: AlertContext) {
  const i = ctx.incident;
  return {
    text: summary(ctx),
    blocks: [
      { type: "header", text: { type: "plain_text", text: `${i.severity.toUpperCase()}: ${i.workflowName}` } },
      { type: "section", text: { type: "mrkdwn", text: `*${i.message}*\n\`${i.code}\` · node *${i.nodeName ?? "—"}* · seen *${i.count}×* · last ${i.lastSeen}` } },
      { type: "section", fields: [{ type: "mrkdwn", text: `*Agent*\n${ctx.agentName ?? "—"}` }, { type: "mrkdwn", text: `*Environment*\n${ctx.execution?.environment ?? "—"}` }] },
      { type: "actions", elements: [{ type: "button", text: { type: "plain_text", text: "Open in Archway Agent Ops" }, url: ctx.consoleUrl }] },
    ],
  };
}

function teamsPayload(ctx: AlertContext) {
  const i = ctx.incident;
  return {
    type: "message",
    attachments: [{
      contentType: "application/vnd.microsoft.card.adaptive",
      content: {
        $schema: "http://adaptivecards.io/schemas/adaptive-card.json", type: "AdaptiveCard", version: "1.4",
        body: [
          { type: "TextBlock", size: "Large", weight: "Bolder", text: `${i.severity.toUpperCase()}: ${i.workflowName}`, color: i.severity === "critical" || i.severity === "high" ? "Attention" : "Warning" },
          { type: "TextBlock", wrap: true, text: i.message },
          { type: "FactSet", facts: [{ title: "Code", value: i.code }, { title: "Node", value: i.nodeName ?? "—" }, { title: "Agent", value: ctx.agentName ?? "—" }, { title: "Occurrences", value: String(i.count) }, { title: "Environment", value: ctx.execution?.environment ?? "—" }] },
        ],
        actions: [{ type: "Action.OpenUrl", title: "Open in Archway Agent Ops", url: ctx.consoleUrl }],
      },
    }],
  };
}

function emailPayload(ch: Channel, ctx: AlertContext) {
  const i = ctx.incident;
  const subject = `${ch.config.subjectPrefix ?? "[Archway]"} ${i.severity.toUpperCase()} · ${i.workflowName}: ${i.code}`;
  const text = `${i.message}\n\nCode: ${i.code}\nNode: ${i.nodeName ?? "—"}\nAgent: ${ctx.agentName ?? "—"}\nOccurrences: ${i.count}\nFirst seen: ${i.firstSeen}\nLast seen: ${i.lastSeen}\n\nOpen: ${ctx.consoleUrl}`;
  return { to: ch.config.to, subject, text, html: `<h3>${i.severity.toUpperCase()}: ${i.workflowName}</h3><p><b>${i.message}</b></p><ul><li>Code: <code>${i.code}</code></li><li>Node: ${i.nodeName ?? "—"}</li><li>Agent: ${ctx.agentName ?? "—"}</li><li>Occurrences: ${i.count}</li></ul><p><a href="${ctx.consoleUrl}">Open in Archway Agent Ops</a></p>` };
}

export function previewPayload(ch: Channel, ctx: AlertContext): unknown {
  switch (ch.type) {
    case "slack": return slackPayload(ctx);
    case "teams": return teamsPayload(ctx);
    case "email": return emailPayload(ch, ctx);
    case "webhook": { try { return JSON.parse(renderTemplate(ch.config.bodyTemplate || "{}", ctx)); } catch { return renderTemplate(ch.config.bodyTemplate || "", ctx); } }
  }
}

async function post(url: string, body: unknown, headers: Record<string, string> = {}, method = "POST") {
  // Chat webhooks (Slack/Teams) do not return CORS headers, so the browser only sees an opaque response.
  const res = await fetch(url, { method, mode: "no-cors", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  return res.type === "opaque" ? "sent (opaque response — the webhook accepted the request)" : `${res.status} ${res.statusText}`;
}

export async function dispatch(ch: Channel, ctx: AlertContext, rule: Rule, s: Settings): Promise<Delivery> {
  const base: Omit<Delivery, "status" | "detail"> = { id: uid("dl"), ts: new Date().toISOString(), ruleId: rule.id, ruleName: rule.name, channelId: ch.id, channelName: ch.name, channelType: ch.type, executionId: ctx.execution?.id, incidentId: ctx.incident.id };
  const payload = previewPayload(ch, ctx);
  const target = ch.type === "email" ? ch.config.relayUrl : ch.type === "webhook" ? ch.config.url : ch.config.webhookUrl;
  const canSend = s.liveSends && !!target && /^https?:\/\//.test(target) && !target.includes("<");
  if (!canSend) {
    const why = !s.liveSends ? "live sends are off in Settings" : !target ? "no endpoint configured" : "endpoint contains a placeholder";
    return { ...base, status: "simulated", detail: `Simulated — ${why}. Payload: ${JSON.stringify(payload).slice(0, 240)}…` };
  }
  try {
    let headers: Record<string, string> = {};
    if (ch.type === "webhook" && ch.config.headers) { try { headers = JSON.parse(ch.config.headers); } catch { /* ignore bad header JSON */ } }
    const detail = await post(target, payload, headers, ch.type === "webhook" ? ch.config.method || "POST" : "POST");
    return { ...base, status: "sent", detail };
  } catch (e) {
    return { ...base, status: "failed", detail: e instanceof Error ? e.message : String(e) };
  }
}

export function mailtoHref(ch: Channel, ctx: AlertContext) {
  const p = emailPayload(ch, ctx);
  return `mailto:${encodeURIComponent(p.to)}?subject=${encodeURIComponent(p.subject)}&body=${encodeURIComponent(p.text)}`;
}

/** Which enabled rules match this incident/execution right now (ignoring cooldown — the store applies it). */
export function matchRules(rules: Rule[], inc: Incident, exec: ExecutionRecord | undefined, errorRate1h: (agentId?: string, wfId?: string) => number): Rule[] {
  return rules.filter((r) => {
    if (!r.enabled) return false;
    if (exec && !r.statuses.includes(exec.status)) return false;
    if (sevRank[inc.severity] < sevRank[r.minSeverity]) return false;
    if (r.agents.length && (!inc.agentId || !r.agents.includes(inc.agentId))) return false;
    if (r.workflows.length && (!exec || !r.workflows.includes(exec.workflowId))) return false;
    if (r.errorRateAbovePct != null && errorRate1h(inc.agentId, exec?.workflowId) < r.errorRateAbovePct) return false;
    return true;
  });
}
