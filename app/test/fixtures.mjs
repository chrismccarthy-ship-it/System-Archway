// Hand-written drafts used by the offline tests and by the eval runner's self-check.
const E = (source, target, protocol, communicationType, extra = {}) => ({
  source, target, label: '', protocol, communicationType,
  authentication: protocol === 'Human' ? 'MFA' : 'OAuth 2.0', encryption: 'TLS 1.3', pii: false, financial: false, ...extra,
});

export const GOOD = {
  nodes: [
    { id: 'customer', type: 'customer', name: 'Customer', description: '' },
    { id: 'web', type: 'web', name: 'Online Banking', description: '' },
    { id: 'crm', type: 'salesforce', name: 'Salesforce', description: '' },
    { id: 'agent', type: 'ai-agent', name: 'Banking Assistant', description: '' },
    { id: 'gateway', type: 'llm-gateway', name: 'LLM Gateway', description: '' },
    { id: 'llm', type: 'llm', name: 'LLM', description: '' },
    { id: 'mcp', type: 'mcp', name: 'MCP Server', description: '' },
    { id: 'mule', type: 'mulesoft', name: 'MuleSoft', description: '' },
    { id: 'core', type: 'fis', name: 'FIS Core Banking', description: '' },
  ],
  edges: [
    E('customer', 'web', 'Human', 'human', { pii: true }),
    E('web', 'crm', 'REST', 'sync', { pii: true }),
    E('crm', 'agent', 'Agent API', 'sync', { pii: true }),
    E('agent', 'gateway', 'LLM Inference', 'sync', { pii: true }),
    E('gateway', 'llm', 'LLM Inference', 'sync'),
    E('agent', 'mcp', 'MCP', 'sync', { financial: true }),
    E('mcp', 'mule', 'REST', 'sync', { financial: true }),
    E('mule', 'core', 'REST', 'sync', { financial: true, authentication: 'mTLS + OAuth 2.0' }),
  ],
};

// Agent wired straight to the core, and personal data sent straight into the model.
export const BAD = {
  nodes: GOOD.nodes.filter((n) => !['gateway', 'mcp', 'mule'].includes(n.id)),
  edges: [
    E('customer', 'web', 'Human', 'human', { pii: true }),
    E('web', 'crm', 'REST', 'sync', { pii: true }),
    E('crm', 'agent', 'Agent API', 'sync', { pii: true }),
    E('agent', 'llm', 'LLM Inference', 'sync', { pii: true }),
    E('agent', 'core', 'REST', 'sync', { financial: true }),
  ],
};

export const envelope = (architecture, extra = {}) => ({
  name: 'AI banking assistant', industry: 'Retail Banking', architecture,
  assumptions: [], conflicts: [], needs_clarification: [], ...extra,
});
