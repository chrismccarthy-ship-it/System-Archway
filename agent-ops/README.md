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
| `src/pages/*` | Overview, Agents, Integrations, Observability, Errors, Notifications, Analytics, Settings |

Live mode needs a Cobalt linked-account session token (generated server-side with the Cobalt backend SDK). The React `Config` component from `@cobaltio/react-cobalt-js` renders inside the Integrations drawer when a token is present.
