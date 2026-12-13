export type ExecStatus = "COMPLETED" | "RUNNING" | "ERRORED" | "STOPPED" | "STOPPING" | "TIMED_OUT";
export type ExecSource = "Event" | "Schedule" | "API Call";
export type ExecType = "SYNC" | "ASYNC";
export type Environment = "test" | "production";
export type NodeStatus = "Success" | "Ready" | "Errored" | "Waiting" | "Stopped" | "Rejected" | "Errored_and_Skipped" | "Timed_Out";
export type Severity = "critical" | "high" | "medium" | "low";

export interface NodeRun {
  node_id: string;
  node_name: string;
  node_type: string;
  node_status: NodeStatus;
  attempts_made: number;
  maximum_attempts: number;
  started_at?: string;
  duration_ms?: number;
  input_data?: unknown;
  latest_output?: unknown;
  error?: string;
  tokens?: number;
}

export interface ExecutionRecord {
  id: string;
  name: string;
  workflowId: string;
  workflowName: string;
  agentId?: string;
  app: { name: string; slug: string };
  triggerApp?: string;
  triggerEvent?: string;
  status: ExecStatus;
  source: ExecSource;
  type: ExecType;
  environment: Environment;
  createdAt: string;
  finishedAt?: string;
  durationMs?: number;
  completion?: number;
  nodes: NodeRun[];
  error?: { message: string; code?: string; nodeId?: string };
}

export interface Workflow {
  id: string;
  name: string;
  description?: string;
  slug?: string;
  published: boolean;
  updatedAt: string;
}

export interface ConnectedApp {
  slug: string;
  name: string;
  category: string;
  icon?: string;
  connected: boolean;
  reauthRequired?: boolean;
  connectedAt?: string;
  authType?: "oauth2" | "keybased";
}

export type Gateway = "managed" | "openrouter" | "bedrock" | "vertex";

export interface Agent {
  id: string;
  name: string;
  description: string;
  status: "active" | "paused" | "draft";
  owner: string;
  systemPrompt: string;
  trigger: { source: ExecSource; event?: string; cron?: string };
  workflows: string[];
  apps: string[];
  model: { gateway: Gateway; model: string; temperature: number };
  guardrails: { maxAttempts: number; timeoutSec: number; approvalRequired: boolean; piiMasking: boolean; onFailure: "retry" | "stop" | "fallback" };
  createdAt: string;
  updatedAt: string;
}

export type ChannelType = "email" | "slack" | "teams" | "webhook";

export interface Channel {
  id: string;
  type: ChannelType;
  name: string;
  enabled: boolean;
  config: Record<string, string>;
  lastDeliveryAt?: string;
  lastStatus?: "sent" | "failed" | "simulated";
}

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  statuses: ExecStatus[];
  minSeverity: Severity;
  agents: string[];
  workflows: string[];
  errorRateAbovePct?: number;
  channels: string[];
  cooldownMin: number;
  lastFiredAt?: string;
}

export interface Delivery {
  id: string;
  ts: string;
  ruleId: string;
  ruleName: string;
  channelId: string;
  channelName: string;
  channelType: ChannelType;
  executionId?: string;
  incidentId?: string;
  status: "sent" | "failed" | "simulated";
  detail: string;
}

export interface Incident {
  id: string;
  fingerprint: string;
  executionIds: string[];
  workflowName: string;
  agentId?: string;
  nodeName?: string;
  message: string;
  code: string;
  severity: Severity;
  count: number;
  firstSeen: string;
  lastSeen: string;
  status: "open" | "acknowledged" | "resolved";
  assignee?: string;
  notes?: string;
  acknowledgedAt?: string;
  resolvedAt?: string;
}

export interface Settings {
  mode: "demo" | "live";
  sessionToken: string;
  baseUrl: string;
  environment: Environment;
  theme: "dark" | "light";
  liveSends: boolean;
  retentionDays: number;
  orgName: string;
}
