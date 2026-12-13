# Under the Archway

**Interactive architecture intelligence for financial services.** Drag systems onto a layered canvas, wire typed connections (REST, MCP, events, zero-copy), and score paths against NIST, OWASP LLM Top 10, PCI DSS, FFIEC. Describe an architecture in English — Archway builds and explains it. 11 FS reference templates. One HTML file, zero dependencies.

> Lucidchart draws the boxes. Archway reasons about them.

---

## Quick start

No build, no install, no server.

```bash
git clone https://github.com/chrismccarthy-ship-it/under-the-archway.git
open under-the-archway/archway.html      # macOS
# or just double-click archway.html
```

Everything runs client-side in a single self-contained HTML file. The only network calls are the two **optional** integrations (Noun Project icons, brand-from-URL) — everything else works fully offline. Works on desktop and mobile (pinch-zoom, tap-to-add, slide-over panels).

---

## What it does

### 🎨 Design
- **Two layout modes** — **Layer Cake** (horizontal layers stacked top-to-bottom for technical dependencies and system-of-record relationships) and **Swimlane** (vertical lanes left-to-right for ownership, domains, and handoffs), with topology-aware **Auto Layout** (flow rank + barycenter sweeps to minimize edge crossings)
- **~90-component library** — Salesforce, Agentforce, Data 360, MuleSoft, Platform Events / CDC, Oracle HCM, Workday, ServiceNow, FIS, Temenos, core banking, payments, SWIFT, credit bureaus, LLMs, MCP, A2A, vector DBs, Kafka, AWS/Azure/GCP, and more
- **Typed connections** — sync, async, event-stream (animated), batch, human, and **zero-copy/virtual** (double line), each with protocol, auth (incl. Named Credential), encryption, latency, volume, and PII/financial data classification
- **React Flow-style handles**, per-node solid/gradient fills, custom edge labels, an editable + draggable legend, light/dark theme, and brand-from-URL (logo + palette extraction)

### 🔍 Analyze
- **Risk engine** — AI-direct-to-core access, PII into models, missing auth, unencrypted sensitive data, point-to-point sprawl, SPOF concentration, vector-store ingestion risk (OWASP LLM08), and un-modeled consent for PII landing in a CDP
- **Framework-cited findings** — every recommendation traces to published control frameworks: NIST SP 800-53 r5 / 800-207 / AI RMF / Privacy Framework, OWASP Top 10 for LLM Applications (2025), PCI DSS v4.0.1, FFIEC IT Handbook, GDPR, GLBA, EU DORA, ISO/IEC 27001 — **independently audited against primary sources (Oct 2026): zero fabricated citations**
- **Architecture health score** (labeled as the illustrative heuristic it is) with one-click highlight-on-canvas

### ⚖️ Compare
- **Path analysis** — pick any two systems; Archway finds every route, classifies each (Direct / Governed integration / Event-driven / Agent-governed MCP / Zero-copy), and scores them across nine dimensions
- **Optimize-for presets** — calibrated so each goal can surface its canonical pattern: *scale* and *reliable* favor event-driven, *fast/cost/simple* favor direct, *security/long-term* favor the governed layer. The balanced default reflects a governed-FS-enterprise stance — disclosed in-product.

### ✨ Optimize
One-click architecture critique with **✅ Accept / ❌ Reject** per suggestion: remove edge crossings (Sugiyama relayout), reroute point-to-point links behind the integration boundary (system-API pattern), insert PII masking before the model (Salesforce-aware: models the Einstein Trust Layer when the stack is on canvas), enforce mTLS on regulated core paths, add an audit event path, switch layout when the flow reads better the other way, and split over-dense diagrams.

### 🤖 Build with English
> *"build: connect Salesforce to FIS with an AI agent, but don't expose PII to the LLM"*

The reasoning engine parses systems and constraints, assembles the governed pattern (Customer → Salesforce → Agent → **LLM Gateway (masking)** → LLM, alongside MCP → Integration Layer → FIS), generates a walkthrough, runs the risk analysis, and explains why. The assistant also answers *why* questions grounded in the live canvas: outage options, MCP vs REST, 10× scale, maintainability, layout choice.

### ▶️ Play
Every template ships a **story mode** — an animated step-by-step walkthrough with a toggleable 💬 talk track, built for executive presentations and architecture reviews.

### ⎙ Export
**PDF** (print-ready: diagram, legend, findings, health score), **JSON** (lossless round-trip — nodes, positions, colors, connections, protocols, layout, story: *this repo can hold your architecture definitions as code*), plus in-session version snapshots.

---

## Reference templates

| Template | Inspired by |
|---|---|
| AI Banking Assistant | Agentforce + MCP + MuleSoft governed-access pattern |
| Real-Time Fraud Detection | AWS streaming Feature Store fraud architecture |
| AI Claims Assistant | Insurance FNOL with legacy SOAP wrapping |
| Open Banking API Platform | AWS FSI Lens open banking (FAPI: mTLS-bound tokens) |
| Modern Core Banking | AWS core-banking guidance (strangler + CDC) |
| Digital / QR Payments | AWS FS payments; ISO 20022 pacs.008 on RTP rails |
| Real-Time Credit Decisioning | AWS credit decisioning + SageMaker Feature Store |
| SWIFT Connectivity on Cloud | Microsoft SWIFT-on-Azure (SWIFTNet PKI signing, HSM) |
| System of Engagement + HCM | Salesforce/MuleSoft SoE-over-SoR pattern |
| Enterprise Data + Agents | Salesforce Data 360 zero-copy reference |
| Data Platform + Loan Agent | Data 360 + Einstein Trust Layer loan-agent example |

Template fidelity was audited against the vendors' published references (Oct 2026): 6 faithful, 5 simplified-but-fair, 0 misrepresentations.

---

## Tech notes

- Canvas (`archway.html`): vanilla JavaScript, hand-rolled SVG rendering — no frameworks, no build step, no external JS. The Agent Ops console is a separate prebuilt single file (see below).
- Fonts (Space Grotesk, IBM Plex Mono) from Google Fonts with system fallback
- No localStorage/cookies; state is in-memory + JSON export
- Mobile-friendly: pinch-zoom, touch targets, drawer library, slide-over inspector
- Optional integrations (both degrade gracefully offline): Noun Project icons (OAuth 1.0a signed in-browser; keys stay in memory) and brand-from-URL (Clearbit/favicon + palette extraction)

## Agent Ops console

`agent-ops.html` is the run-time companion to the canvas: the canvas says *how* systems should connect, Agent Ops is where the AI agents and integrations that implement those connections are built, watched and reported on. Open it from the **⚙ Agent Ops** button in the toolbar, or double-click the file. Like the canvas it is a single self-contained HTML file.

| Page | What it does |
|---|---|
| Overview | 24h health: executions, success rate, failures, p95, active agents, connected apps, open incidents |
| Agents | Agent builder (identity → trigger → workflows & apps → model gateway → guardrails → review), pause / activate / duplicate |
| Integrations | Application catalogue; in live mode each app renders Cobalt's `Config` component (OAuth / key connect, field mapping, workflow toggles) |
| Executions | Every run with per-node trace, waterfall, attempts, inputs / outputs, retry and stop, CSV export |
| Errors | Failures grouped into incidents by workflow + code + node; severity, acknowledge / assign / resolve, runbooks, bulk retry |
| Notifications | Channels for **email**, **Slack**, **Microsoft Teams** and **custom webhooks** (PagerDuty, ServiceNow, your API); routing rules with severity, scope, error-rate threshold and cooldown; delivery log with payload preview |
| Analytics & Reports | Volume, success by workflow, p50 / p95, errors by code and app, agent runs and model tokens, MTTA / MTTR, notification delivery; section toggles, CSV / JSON export, print to PDF |
| Settings | Demo vs live mode, Cobalt session token and base URL, environment, live-send switch, theme |

**Demo vs live.** Out of the box the console runs on deterministic demo data generated in the browser. Paste a Cobalt (Refold) linked-account **session token** in Settings and it switches to live mode: applications, workflows and executions come from the Cobalt frontend SDK (`@cobaltio/cobalt-js`), and the Integrations page embeds `@cobaltio/react-cobalt-js`. Agents, channels, rules and incident state live in this browser's `localStorage` under `archway.agentops.*` (Cobalt has no agent object of its own).

**Notifications** are simulated until *Live notification sends* is switched on in Settings, so you can demo the rules engine and see exact Slack Block Kit / Teams Adaptive Card / webhook payloads with nothing leaving the browser. Email goes through a relay URL you provide (a Cobalt workflow, Power Automate flow or your own function that accepts `{to, from, subject, text, html}`), with a `mailto:` fallback.

**Live overlay on the canvas.** Press **⚡ Live** in the canvas toolbar (or open `archway.html?template=agentfabric&live=1`, which the console's *Live on canvas* button does). The canvas loads `agent-ops.html?bridge=1` in a hidden iframe and receives a health snapshot over `postMessage`, so it works from `file://` and from any web host. With Live on:

- Connections bound to a Cobalt workflow are recoloured by 24h success rate (green ≥95%, amber 85–95% or open incidents, red <85% or a critical incident), carry the rate in their label and a badge with open incident count. Systems bound to a Cobalt application get a status dot (connected / re-auth / not connected).
- The Inspector gains a **Runtime · Agent Ops** section: pick the workflow or app to bind, see success rate, p95, incidents and the owning agent's guardrails, jump to the filtered Executions or Incidents page, **replay** the last run or last failure as a step-through on the diagram, or **retry** the failed execution without leaving the canvas.
- **Analyze** adds runtime findings beside the design-time ones: integrations failing or degraded in production, PII connections served by an agent with masking off, connectors needing re-authentication, and workflows running in Cobalt that are not drawn on the diagram (undocumented integrations).
- Bindings are saved in the architecture JSON (`schemaVersion: 3`: `nodes[].runtime.app`, `edges[].runtime.workflow`) so they round-trip through export, import and Git. **Auto-bind** matches by type and name when a diagram has no bindings yet.

The **Agentic Integration Fabric** template ships pre-bound to the demo workflows, so the overlay lights up immediately.

**Building it.** Source is in [`agent-ops/`](agent-ops/) (Vite + React + TypeScript). `npm install && npm run build` type-checks, bundles everything into one file and writes `agent-ops.html` to the repo root. `npm run dev` for a live-reload dev server.

## Disclaimer

Archway's analysis maps findings to published control frameworks for traceability, and its scoring presets encode a governed-enterprise editorial stance (disclosed in-product). It is a design and communication aid — not a compliance assessment, audit, or substitute for your security and architecture review processes.

## License

MIT — see [LICENSE](LICENSE).
