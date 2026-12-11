// The contract the model writes to. It is deliberately smaller than Archway's export format:
// the model decides what exists and how it connects; the server fills in category, lane and
// position from the real catalog and layout code.
//
// The vocabulary is closed. Every enum below is read from the page's own catalog, so the model
// cannot invent a component type, protocol or connection mode.
import { z } from 'zod';
import { getEngine } from './engine.mjs';

const engine = getEngine();
export const CATALOG = engine.catalog();
export const CATALOG_BY_TYPE = Object.fromEntries(CATALOG.map((t) => [t.type, t]));
export const TYPES = CATALOG.map((t) => t.type);
export const PROTOCOLS = engine.protocols();
export const MODES = engine.modes();
// The option lists the inspector offers in the page.
export const AUTH = ['OAuth 2.0', 'mTLS + OAuth 2.0', 'mTLS', 'Named Credential (per-user OAuth)', 'API Key',
  'SASL/SCRAM', 'WS-Security', 'Service Account', 'IAM Role', 'MFA', 'Biometric / MFA', 'SSO', 'None'];
export const ENCRYPTION = ['TLS 1.3', 'TLS 1.2', 'mTLS', 'Field-level + TLS', 'None'];

// Strict structured output rules: every field required, no optional fields, no records.
export const NodeDraft = z.object({
  id: z.string().describe('Short unique slug, lowercase letters, digits and hyphens, e.g. "crm" or "core-banking".'),
  type: z.enum(TYPES).describe('Component type key from the Archway catalog.'),
  name: z.string().describe('Display name, e.g. "Salesforce" or "FIS Core Banking".'),
  description: z.string().describe('One short sentence on what this system does here. Empty string to use the catalog default.'),
});

export const EdgeDraft = z.object({
  source: z.string().describe('id of the node the call or data flow starts from.'),
  target: z.string().describe('id of the node it goes to.'),
  label: z.string().describe('Short verb phrase, e.g. "getTransactions" or "masked prompt". Empty string if none.'),
  protocol: z.enum(PROTOCOLS),
  communicationType: z.enum(MODES),
  authentication: z.enum(AUTH).describe('Use the literal "None" only when the connection truly has no authentication.'),
  encryption: z.enum(ENCRYPTION).describe('Use the literal "None" only when the connection is unencrypted.'),
  pii: z.boolean().describe('True if this connection carries personal data. Do not set false just to clear a finding.'),
  financial: z.boolean().describe('True if this connection carries account or transaction data.'),
});

export const ArchitectureDraft = z.object({
  nodes: z.array(NodeDraft),
  edges: z.array(EdgeDraft),
});

export const DraftEnvelope = z.object({
  name: z.string().describe('Title for the architecture, under 60 characters.'),
  industry: z.string().describe('Industry label, e.g. "Retail Banking".'),
  architecture: ArchitectureDraft,
  assumptions: z.array(z.string()).describe('Choices you made that the request did not specify. Empty if none.'),
  conflicts: z.array(z.string()).describe('Places where the request asked for something unsafe or contradictory and what you did instead. Empty if none.'),
  needs_clarification: z.array(z.string()).describe('Questions the requester should answer to improve the design. Empty if none.'),
});
