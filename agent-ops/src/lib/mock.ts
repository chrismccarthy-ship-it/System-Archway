import type { Agent, Channel, ConnectedApp, ExecStatus, ExecutionRecord, NodeRun, NodeStatus, Rule, Workflow } from "./types";

// Deterministic PRNG so the demo looks the same every time it opens.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const DEMO_APPS: ConnectedApp[] = [
  { slug: "salesforce", name: "Salesforce", category: "CRM", connected: true, connectedAt: "2026-10-02T14:20:00Z", authType: "oauth2" },
  { slug: "sap", name: "SAP S/4HANA", category: "ERP", connected: true, connectedAt: "2026-10-05T09:10:00Z", authType: "keybased" },
  { slug: "workday", name: "Workday", category: "HCM", connected: true, reauthRequired: true, connectedAt: "2026-09-21T11:00:00Z", authType: "oauth2" },
  { slug: "oracle-fusion", name: "Oracle Fusion", category: "ERP", connected: false, authType: "keybased" },
  { slug: "netsuite", name: "NetSuite", category: "ERP", connected: true, connectedAt: "2026-11-12T16:45:00Z", authType: "keybased" },
  { slug: "servicenow", name: "ServiceNow", category: "ITSM", connected: true, connectedAt: "2026-10-30T08:00:00Z", authType: "oauth2" },
  { slug: "slack", name: "Slack", category: "Collaboration", connected: true, connectedAt: "2026-10-01T10:00:00Z", authType: "oauth2" },
  { slug: "msteams", name: "Microsoft Teams", category: "Collaboration", connected: false, authType: "oauth2" },
  { slug: "fis", name: "FIS Core Banking", category: "Core banking", connected: true, connectedAt: "2026-10-18T13:30:00Z", authType: "keybased" },
  { slug: "temenos", name: "Temenos Transact", category: "Core banking", connected: false, authType: "keybased" },
  { slug: "snowflake", name: "Snowflake", category: "Data", connected: true, connectedAt: "2026-11-02T12:00:00Z", authType: "keybased" },
  { slug: "jira", name: "Jira", category: "Work management", connected: false, authType: "oauth2" },
];

export const DEMO_WORKFLOWS: Workflow[] = [
  { id: "wf_case_sync", name: "Case → ServiceNow Incident Sync", slug: "servicenow", published: true, updatedAt: "2026-12-01T10:00:00Z", description: "Mirror high-priority Salesforce cases into ServiceNow with SLA fields." },
  { id: "wf_kyc_refresh", name: "KYC Refresh from Core Banking", slug: "fis", published: true, updatedAt: "2026-11-28T09:00:00Z", description: "Pull KYC status from FIS, enrich the customer record, and flag exceptions." },
  { id: "wf_order_to_cash", name: "Order-to-Cash: Salesforce → SAP", slug: "sap", published: true, updatedAt: "2026-12-04T15:30:00Z", description: "Create SAP sales orders from closed-won opportunities." },
  { id: "wf_hcm_onboard", name: "Workday Hire → Salesforce User", slug: "workday", published: true, updatedAt: "2026-11-15T12:00:00Z", description: "Provision users and territories when a hire completes in Workday." },
  { id: "wf_dispute_intake", name: "Dispute Intake Agent", slug: "salesforce", published: true, updatedAt: "2026-12-06T08:15:00Z", description: "Classify an inbound dispute, draft the case plan, and post to the rep." },
  { id: "wf_revenue_rollup", name: "Nightly Revenue Rollup → Snowflake", slug: "snowflake", published: true, updatedAt: "2026-11-20T02:00:00Z", description: "Aggregate NetSuite invoices into the finance mart." },
  { id: "wf_draft_payment_rails", name: "Payment Rails Reconciliation (draft)", slug: "fis", published: false, updatedAt: "2026-12-08T17:40:00Z" },
];

export const DEMO_AGENTS: Agent[] = [
  {
    id: "ag_dispute", name: "Dispute Intake Agent", description: "Reads inbound disputes, verifies identity, classifies the merchant, drafts the case plan and hands off to a rep when confidence is low.",
    status: "active", owner: "C. McCarthy", systemPrompt: "You are a retail-banking disputes specialist. Never expose PAN or SSN. Cite the dispute policy article when you draft a plan.",
    trigger: { source: "Event", event: "salesforce.case.created" }, workflows: ["wf_dispute_intake", "wf_case_sync"], apps: ["salesforce", "fis", "servicenow"],
    model: { gateway: "bedrock", model: "anthropic.claude-sonnet", temperature: 0.2 },
    guardrails: { maxAttempts: 3, timeoutSec: 90, approvalRequired: true, piiMasking: true, onFailure: "retry" },
    createdAt: "2026-10-12T10:00:00Z", updatedAt: "2026-12-06T08:15:00Z",
  },
  {
    id: "ag_o2c", name: "Order-to-Cash Agent", description: "Turns closed-won opportunities into SAP orders, resolves pricing-condition mismatches, and escalates credit holds.",
    status: "active", owner: "Finance Ops", systemPrompt: "You reconcile Salesforce quotes against SAP pricing conditions. Prefer stopping over guessing on tax codes.",
    trigger: { source: "Event", event: "salesforce.opportunity.closed_won" }, workflows: ["wf_order_to_cash"], apps: ["salesforce", "sap", "netsuite"],
    model: { gateway: "openrouter", model: "openai/gpt-4.1", temperature: 0.1 },
    guardrails: { maxAttempts: 2, timeoutSec: 120, approvalRequired: false, piiMasking: false, onFailure: "stop" },
    createdAt: "2026-10-20T10:00:00Z", updatedAt: "2026-12-04T15:30:00Z",
  },
  {
    id: "ag_kyc", name: "KYC Refresh Agent", description: "Scheduled refresh of KYC status from core banking with exception routing to compliance.",
    status: "active", owner: "Compliance", systemPrompt: "Summarize KYC exceptions for a compliance analyst. Do not make eligibility decisions.",
    trigger: { source: "Schedule", cron: "0 */4 * * *" }, workflows: ["wf_kyc_refresh"], apps: ["fis", "salesforce"],
    model: { gateway: "managed", model: "refold-default", temperature: 0.0 },
    guardrails: { maxAttempts: 3, timeoutSec: 300, approvalRequired: false, piiMasking: true, onFailure: "retry" },
    createdAt: "2026-09-30T10:00:00Z", updatedAt: "2026-11-28T09:00:00Z",
  },
  {
    id: "ag_hcm", name: "Hire-to-Provision Agent", description: "Provisions Salesforce users, roles and territories when Workday completes a hire.",
    status: "paused", owner: "IT Ops", systemPrompt: "Map Workday job profiles to Salesforce roles using the mapping table. Ask before creating a new role.",
    trigger: { source: "Event", event: "workday.hire.completed" }, workflows: ["wf_hcm_onboard"], apps: ["workday", "salesforce"],
    model: { gateway: "vertex", model: "gemini-2.5-pro", temperature: 0.1 },
    guardrails: { maxAttempts: 2, timeoutSec: 60, approvalRequired: true, piiMasking: true, onFailure: "fallback" },
    createdAt: "2026-10-01T10:00:00Z", updatedAt: "2026-11-15T12:00:00Z",
  },
  {
    id: "ag_rev", name: "Revenue Rollup Agent", description: "Nightly finance mart build with anomaly notes for the controller.",
    status: "draft", owner: "Finance Ops", systemPrompt: "Explain revenue variances above 3% in plain English with the invoice IDs that drive them.",
    trigger: { source: "Schedule", cron: "0 2 * * *" }, workflows: ["wf_revenue_rollup"], apps: ["netsuite", "snowflake"],
    model: { gateway: "managed", model: "refold-default", temperature: 0.3 },
    guardrails: { maxAttempts: 1, timeoutSec: 600, approvalRequired: false, piiMasking: false, onFailure: "stop" },
    createdAt: "2026-11-20T10:00:00Z", updatedAt: "2026-11-20T10:00:00Z",
  },
];

const ERRORS = [
  { code: "SAP_PRICING_MISMATCH", message: "Pricing condition ZPR0 missing for material 4410-22", node: "Create SAP sales order", wf: "wf_order_to_cash", sev: "high" },
  { code: "HTTP_429", message: "ServiceNow rate limit exceeded (429) after 3 attempts", node: "Create ServiceNow incident", wf: "wf_case_sync", sev: "medium" },
  { code: "AUTH_EXPIRED", message: "Workday OAuth token expired; re-authentication required", node: "Fetch Workday hire", wf: "wf_hcm_onboard", sev: "critical" },
  { code: "SCHEMA_DRIFT", message: "FIS response field kycStatus renamed to kyc_status", node: "Fetch KYC status", wf: "wf_kyc_refresh", sev: "high" },
  { code: "LLM_TIMEOUT", message: "Model call exceeded 90s timeout on classification step", node: "Classify dispute", wf: "wf_dispute_intake", sev: "medium" },
  { code: "PII_GUARDRAIL", message: "Masking policy blocked PAN from reaching model; execution rejected", node: "Draft case plan", wf: "wf_dispute_intake", sev: "low" },
  { code: "SNOWFLAKE_WAREHOUSE_SUSPENDED", message: "Warehouse FIN_WH suspended; resume failed", node: "Load finance mart", wf: "wf_revenue_rollup", sev: "high" },
] as const;

const NODE_TEMPLATES: Record<string, { name: string; type: string }[]> = {
  wf_case_sync: [{ name: "Case created trigger", type: "trigger" }, { name: "Fetch account context", type: "salesforce" }, { name: "Map SLA fields", type: "transform" }, { name: "Create ServiceNow incident", type: "servicenow" }, { name: "Write back incident number", type: "salesforce" }],
  wf_kyc_refresh: [{ name: "Schedule trigger", type: "trigger" }, { name: "Fetch KYC status", type: "fis" }, { name: "Summarize exceptions", type: "llm" }, { name: "Update customer record", type: "salesforce" }, { name: "Notify compliance", type: "slack" }],
  wf_order_to_cash: [{ name: "Opportunity closed-won", type: "trigger" }, { name: "Fetch quote lines", type: "salesforce" }, { name: "Reconcile pricing", type: "llm" }, { name: "Create SAP sales order", type: "sap" }, { name: "Post invoice stub", type: "netsuite" }],
  wf_hcm_onboard: [{ name: "Hire completed", type: "trigger" }, { name: "Fetch Workday hire", type: "workday" }, { name: "Map role & territory", type: "llm" }, { name: "Create Salesforce user", type: "salesforce" }],
  wf_dispute_intake: [{ name: "Case created", type: "trigger" }, { name: "Verify identity (SMS)", type: "fis" }, { name: "Classify dispute", type: "llm" }, { name: "Draft case plan", type: "llm" }, { name: "Post plan to rep", type: "salesforce" }, { name: "Create ServiceNow incident", type: "servicenow" }],
  wf_revenue_rollup: [{ name: "Nightly schedule", type: "trigger" }, { name: "Extract invoices", type: "netsuite" }, { name: "Load finance mart", type: "snowflake" }, { name: "Explain variances", type: "llm" }],
};

const WF_AGENT: Record<string, string> = { wf_dispute_intake: "ag_dispute", wf_case_sync: "ag_dispute", wf_order_to_cash: "ag_o2c", wf_kyc_refresh: "ag_kyc", wf_hcm_onboard: "ag_hcm", wf_revenue_rollup: "ag_rev" };

export function generateExecutions(days = 14, perDay = 46, seed = 7): ExecutionRecord[] {
  const r = rng(seed);
  const out: ExecutionRecord[] = [];
  const now = Date.now();
  const wfs = DEMO_WORKFLOWS.filter((w) => w.published && NODE_TEMPLATES[w.id]);
  for (let d = days - 1; d >= 0; d--) {
    const dayStart = now - d * 86_400_000;
    // Volume ramps with a mid-week bump; day 3 ago has an incident spike.
    const n = Math.round(perDay * (0.75 + r() * 0.5) * (d === 3 ? 1.5 : 1));
    for (let i = 0; i < n; i++) {
      const wf = wfs[Math.floor(r() * wfs.length)];
      const ts = dayStart - Math.floor(r() * 86_400_000 * (d === 0 ? 0.65 : 1));
      const base = NODE_TEMPLATES[wf.id];
      const failP = d === 3 ? 0.22 : wf.id === "wf_hcm_onboard" ? 0.18 : 0.06;
      const roll = r();
      let status: ExecStatus = "COMPLETED";
      if (roll < failP) status = "ERRORED";
      else if (roll < failP + 0.02) status = "TIMED_OUT";
      else if (roll < failP + 0.03) status = "STOPPED";
      if (d === 0 && i > n - 4 && r() > 0.3) status = "RUNNING";
      const errPool = ERRORS.filter((e) => e.wf === wf.id);
      const err = status === "ERRORED" || status === "TIMED_OUT" ? errPool[Math.floor(r() * errPool.length)] ?? ERRORS[1] : undefined;
      const failIdx = err ? Math.max(1, base.findIndex((b) => b.name === err.node)) : -1;
      let elapsed = 0;
      const nodes: NodeRun[] = base.map((b, idx) => {
        const dur = b.type === "llm" ? 1800 + r() * 6500 : b.type === "trigger" ? 40 + r() * 60 : 250 + r() * 1400;
        let st: NodeStatus = "Success";
        if (status === "RUNNING") st = idx < 2 ? "Success" : idx === 2 ? "Waiting" : "Ready";
        else if (err && idx === failIdx) st = status === "TIMED_OUT" ? "Timed_Out" : err.code === "PII_GUARDRAIL" ? "Rejected" : "Errored";
        else if (err && idx > failIdx) st = "Errored_and_Skipped";
        else if (status === "STOPPED" && idx >= 3) st = "Stopped";
        const started = ts + elapsed;
        const counted = st === "Success" || st === "Errored" || st === "Timed_Out" || st === "Rejected";
        if (counted) elapsed += dur;
        const attempts = st === "Errored" || st === "Timed_Out" ? (err?.code === "HTTP_429" ? 3 : 1 + Math.floor(r() * 2)) : 1;
        return {
          node_id: `${wf.id}_n${idx}`, node_name: b.name, node_type: b.type, node_status: st, attempts_made: attempts, maximum_attempts: 3,
          started_at: new Date(started).toISOString(), duration_ms: counted ? Math.round(dur) : undefined,
          input_data: idx === 0 ? { event: wf.id, record_id: `a0${Math.floor(r() * 9e6).toString(36).toUpperCase()}` } : { from: base[idx - 1].name },
          latest_output: st === "Success" ? { ok: true, records: 1 + Math.floor(r() * 4) } : st === "Errored" || st === "Timed_Out" || st === "Rejected" ? { ok: false, error: err?.message } : undefined,
          error: (st === "Errored" || st === "Timed_Out" || st === "Rejected") ? err?.message : undefined,
          tokens: b.type === "llm" && counted ? 900 + Math.floor(r() * 3200) : undefined,
        };
      });
      const app = DEMO_APPS.find((a) => a.slug === wf.slug) ?? DEMO_APPS[0];
      out.push({
        id: `exe_${(ts % 1e9).toString(36)}${i.toString(36)}`, name: wf.name, workflowId: wf.id, workflowName: wf.name, agentId: WF_AGENT[wf.id],
        app: { name: app.name, slug: app.slug }, triggerApp: base[0].type === "trigger" ? (wf.slug === "salesforce" || wf.id.includes("case") || wf.id.includes("order") ? "Salesforce" : app.name) : undefined,
        triggerEvent: DEMO_AGENTS.find((a) => a.id === WF_AGENT[wf.id])?.trigger.event,
        status, source: wf.id.includes("rollup") || wf.id.includes("kyc") ? "Schedule" : r() < 0.15 ? "API Call" : "Event",
        type: r() < 0.3 ? "SYNC" : "ASYNC", environment: r() < 0.12 ? "test" : "production",
        createdAt: new Date(ts).toISOString(), finishedAt: status === "RUNNING" ? undefined : new Date(ts + elapsed).toISOString(), durationMs: status === "RUNNING" ? undefined : Math.round(elapsed),
        completion: status === "RUNNING" ? Math.round((2 / base.length) * 100) : status === "COMPLETED" ? 100 : Math.round((failIdx / base.length) * 100),
        nodes, error: err ? { message: err.message, code: err.code, nodeId: `${wf.id}_n${failIdx}` } : undefined,
      });
    }
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const errorSeverity = (code?: string) => (ERRORS.find((e) => e.code === code)?.sev ?? "medium") as "critical" | "high" | "medium" | "low";

export const DEMO_CHANNELS: Channel[] = [
  { id: "ch_email_ops", type: "email", name: "Integration Ops mailbox", enabled: true, config: { to: "integration-ops@example.com", relayUrl: "", subjectPrefix: "[Archway]" } },
  { id: "ch_slack", type: "slack", name: "#agent-ops-alerts", enabled: true, config: { webhookUrl: "", channel: "#agent-ops-alerts" } },
  { id: "ch_teams", type: "teams", name: "FS Integration Team", enabled: false, config: { webhookUrl: "" } },
  { id: "ch_pd", type: "webhook", name: "PagerDuty Events API", enabled: true, config: { url: "https://events.pagerduty.com/v2/enqueue", method: "POST", headers: '{"Content-Type":"application/json"}', bodyTemplate: '{"routing_key":"<ROUTING_KEY>","event_action":"trigger","dedup_key":"{{incident.fingerprint}}","payload":{"summary":"{{incident.message}}","severity":"{{incident.severity}}","source":"archway-agent-ops","component":"{{incident.workflowName}}"}}' } },
];

export const DEMO_RULES: Rule[] = [
  { id: "rl_critical", name: "Critical failures → page on-call", enabled: true, statuses: ["ERRORED", "TIMED_OUT"], minSeverity: "critical", agents: [], workflows: [], channels: ["ch_pd", "ch_slack"], cooldownMin: 15 },
  { id: "rl_all_errors", name: "Any error → Slack + email", enabled: true, statuses: ["ERRORED", "TIMED_OUT", "STOPPED"], minSeverity: "low", agents: [], workflows: [], channels: ["ch_slack", "ch_email_ops"], cooldownMin: 10 },
  { id: "rl_o2c_rate", name: "Order-to-Cash error rate > 10% (1h)", enabled: true, statuses: ["ERRORED"], minSeverity: "low", agents: ["ag_o2c"], workflows: [], errorRateAbovePct: 10, channels: ["ch_teams", "ch_email_ops"], cooldownMin: 60 },
];
