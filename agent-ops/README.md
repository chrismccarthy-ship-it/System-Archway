# Archway Agent Ops

Agent & integration console for the Archway project, built on the Cobalt (Refold) frontend SDKs.

- `npm install` · `npm run dev` — dev server with demo data
- `npm run build` — type-check, bundle to a single inlined HTML and copy it to `../agent-ops.html`
- `npm run typecheck`

Source layout:

| Path | Purpose |
|---|---|
| `src/lib/types.ts` | Normalised records: ExecutionRecord, Agent, Channel, Rule, Incident, Settings |
| `src/lib/cobaltClient.ts` | Adapter over `@cobaltio/cobalt-js` (apps, workflows, executions, retry) |
| `src/lib/mock.ts` | Deterministic demo dataset (12 apps, 7 workflows, 5 agents, 14 days of executions) |
| `src/lib/notify.ts` | Payload builders (Slack Block Kit, Teams Adaptive Card, email, templated webhook), rule matching, dispatch |
| `src/lib/store.tsx` | App state, localStorage persistence, incident derivation, rule engine |
| `src/lib/bridge.ts`, `src/components/Bridge.tsx` | Health snapshot + postMessage bridge for the Archway canvas (`?bridge=1` renders the bridge alone) |
| `src/pages/*` | Overview, Agents, Integrations, Observability, Errors, Notifications, Analytics, Settings |

Live mode needs a Cobalt linked-account session token (generated server-side with the Cobalt backend SDK). The React `Config` component from `@cobaltio/react-cobalt-js` renders inside the Integrations drawer when a token is present.

## Canvas bridge

`archway.html` embeds `agent-ops.html?bridge=1` and speaks a small protocol over `postMessage`:

| Message | Direction | Purpose |
|---|---|---|
| `archway:hello` | canvas → bridge | request a snapshot (also sent every 30s) |
| `archway:health` | bridge → canvas | `HealthSnapshot`: totals, apps, workflows, agents, open incidents, recent executions with node traces |
| `archway:retry` `{executionId}` | canvas → bridge | re-run an execution; answered with `archway:ack` |
| `archway:resolve` `{incidentId}` | canvas → bridge | resolve an incident |

Deep links the canvas uses: `#/observability?workflow=<id>`, `#/errors?workflow=<id>`, `#/integrations`.
