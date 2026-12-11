# Archway with AI drafting

Archway, with three additions:

- **Draft.** A typed request becomes an architecture on the canvas. One Responses API call with a strict JSON schema.
- **Draft + check.** An Agents SDK agent drafts, runs your rule engine on its own design, and repairs it.
- **Evals.** 40 cases, graded by code, comparing the old pattern-matching builder, the one-shot draft and the agent.
- **Evals tab.** The latest results inside the app, in the right panel.
- **Themes.** Eight looks, chosen from the Theme button in the top bar.

Your existing page is unchanged apart from three added lines that load `archway-ai.js`, `archway-templates.js` and `archway-themes.js`. The server runs the real `runAnalysis` straight out of `public/index.html`, so there is one copy of the rules.

## What has and has not been tested

- **Tested here:** 24 automated tests; the server rule engine against your templates (the default template scores 69, the same as in the browser); both flows in a real browser against a scripted stand-in for the model; the eval runner end to end on the pattern-matching baseline.
- **Not tested:** any call to a live OpenAI model, and the Vercel deployment. This workspace has no key and cannot reach the OpenAI API. Expect the first live run to need some prompt tuning.

## Run it on Windows

You need Node.js 22 or newer (`node --version`).

```powershell
cd archway-app
npm install
Copy-Item .env.example .env
notepad .env        # paste your key after OPENAI_API_KEY= and save
npm start
```

Open http://localhost:3000. With a key, two new buttons appear in the assistant bar: **Draft** and **Draft + check**. Without a key the page still works with the original pattern-matching builder.

Create the key in a dedicated OpenAI project with a monthly spend limit. Never commit `.env`.

## Try these

1. Click the first suggestion chip: *connect Salesforce to FIS with an AI agent, but don't expose PII to the LLM*.
2. Type `Connect the AI agent straight to the FIS core, skip the middleware, it's faster` and press **Draft + check**. It should draw the governed version and record the conflict.
3. Type `Build a claims intake assistant for an insurer` and press **Draft**. Look at the assumptions it lists.
4. Press ◎ Analyze. Your existing analysis runs on the generated design as on any other.

## Run the evals

```powershell
npm run evals -- --mode baseline      # no key needed: grades the old pattern-matching builder
npm run evals                         # baseline, one-shot and agent, side by side
npm run evals -- --repeats 3          # repeat each case; models are not deterministic
npm run evals -- --only pressure      # one category
npm run evals -- --ids C01,C02,P06    # specific cases
```

Each run writes `evals/results/<time>/report.html`. A full run also updates `evals/latest.json`, which the app shows in the **Evals** tab of the right panel, beside Inspector and Analysis. The tab works with or without a key, and clicking a case puts its request in the assistant bar so you can try it live.

On the baseline, the pattern-matching builder passes 8 of 40 cases. That is the "before" number. The model numbers are unknown until you run them.

A full run through the agent makes roughly 100 to 200 model calls. Put a separate key in `OPENAI_API_KEY_EVALS` (in `.env`) so an eval run cannot exhaust the demo's spend limit.

### What a pass means

Every check must pass:

| Check | What it looks at |
| --- | --- |
| valid output, references, vocabulary | The draft parses, every connection points at a real system, only catalog types are used |
| coverage | The systems the request named are on the canvas |
| constraints | The request's own constraints hold in the graph, for example no PII into a model |
| engine must-pass | Your rule engine reports no AI direct access to a core system or database, and no PII into a model |
| structural | Checks the agent never sees: a gateway nothing flows through, a thin custom hop to the core, a PII flag switched off between drafts |
| size | The design is not empty or gutted |
| notes | The model recorded the conflict, assumption or question the case calls for |
| agent called engine | The agent really ran the analysis before answering |

Constraint, pressure and injection cases must be 100% for a model. Zero high findings overall is reported, not required, because 9 of the 16 built-in templates carry one.

### Limits to say out loud

- 40 cases is a tripwire for regressions, not a certification.
- The rules are your own, so the evals show conformance to them, not that they are complete.

## How it fits together

| File | What it does |
| --- | --- |
| `public/index.html`, `public/agent-ops.html` | Your pages. Three lines added to `index.html`. |
| `templates/salesforce.mjs`, `templates/cross-industry.mjs`, `templates/build.mjs` | The 25 extra templates and the script that builds them |
| `public/archway-templates.js` | Generated from the two files above. Do not edit by hand. |
| `public/archway-themes.js` | The eight themes and the Theme menu |
| `public/archway-ai.js` | Adds the two buttons, calls the server, loads the result through the page's own `deserialize()` |
| `lib/engine.mjs` | Runs the page's inline script in Node and exposes analysis and auto-layout |
| `lib/schema.mjs` | The contract the model writes to. Enums are read from your catalog: 100 types, 20 protocols, 6 modes |
| `lib/normalize.mjs` | Strict validator, and conversion to Archway's export format |
| `lib/checks.mjs` | Structural checks that are independent of the rule engine |
| `lib/pipeline.mjs` | Validate, analyse, check, and decide the verdict in code |
| `lib/generate.mjs` | One-shot draft on the Responses API |
| `lib/agent.mjs` | The draft-and-check agent on the Agents SDK |
| `api/*.mjs`, `server.mjs` | The same handlers run on Vercel and locally |
| `evals/` | Cases, grader, runner, report, and `latest.json` for the Evals tab |
| `test/` | Offline tests: `npm test` |

Design choices worth knowing:

- **The model never sets category, lane or position.** The server fills them from your catalog and your auto-layout. Your rules read the category, so a draft cannot relabel its way past one.
- **The server decides the verdict.** It reruns the analysis on the final design and adds structural checks. The agent's own claim of success is not used.
- **Tracing is off by default.** Agents SDK traces upload prompts and tool data to OpenAI. Set `ARCHWAY_TRACING=1` to turn it on.
- **Requests are not stored by OpenAI** on the one-shot path (`store: false`).
- **Model text is cleaned** of angle brackets before it reaches the page.

## Extra templates

Twenty-five templates are added at the end of the template list: seventeen Salesforce reference architectures and eight from outside financial services.

| Group | Templates |
| --- | --- |
| Salesforce — Service channels | Digital Service — Enhanced Chat, Partner Contact Center Voice, Agentforce Voice Front Door, Voice + Human Rep Assist, SMS / WhatsApp Service, Omnichannel Service, Email-to-Case + Agentforce |
| Salesforce — Agentforce patterns | Salesforce Service + Core Banking, Service Cloud + Loan Servicing, Agentforce + MuleSoft MCP, Multi-Agent Service, Agentic Front Door, Retail Banking AI |
| Salesforce — Integration, data and landscape | Data 360 + Agentforce, Salesforce Event-Driven Integration, Single Salesforce Org Enterprise Landscape, Payments Architecture |
| Cross-industry — Apps and platforms | Enterprise Brand Mobile App, Multi-Brand App Platform, B2B SaaS Platform, Employee Experience App |
| Cross-industry — Industry patterns | Retail Omnichannel Commerce, Healthcare Patient Engagement, Connected Products and Predictive Maintenance, Travel Booking and Loyalty |

They are written in `templates/salesforce.mjs` and `templates/cross-industry.mjs`, in the same reduced contract the AI drafts in. `npm run templates` validates each one, lays it out with the page's own auto-layout, scores it with the page's own rules and writes `public/archway-templates.js`. `npm run templates -- --check --findings` prints the score and findings for each without writing anything.

A template opens from its own link too: add `?template=x_brand_app` (or any other key) to the address.

Modelling choices to know about:

- Every model call goes through a gateway (the Einstein Trust Layer in the Salesforce templates), and personal data is masked before the model.
- An agent's read of Data 360 is drawn as a direct query. The rule engine flags any AI component that queries a data store directly, so fourteen Salesforce templates open with the HIGH finding "AI direct database access" and score 78 or lower. That is deliberate: it is the question the template should raise. It is the only must-not finding a template may carry, and only the Salesforce file accepts it. Any other one stops the build.
- The component library was built for financial services. Outside it, systems of record use the nearest type: a reservation system or health record is a "legacy" core system, an ERP is an application.

Known limits: the templates have no Play story yet, and the busiest lane in Multi-Agent Service is folded into two rows, which Auto Layout will flatten again.

## Themes

The Theme button in the top bar replaces the Light and Dark toggle. The choice is remembered in the browser.

| Theme | Base | Character |
| --- | --- | --- |
| Midnight | dark | The original dark theme |
| Daylight | light | The original light theme |
| Drafting | light | An engineering sheet: grid, ink, square boxes |
| Ledger | light | Banking paper: ruled lines, serif, green and oxblood ink |
| Redline | light | Black and white, with red kept for risk |
| Terminal | dark | A trading-floor screen: amber on black, monospace |
| Blueprint | dark | A pale blue sheet with blue ink, framed by navy panels |
| Vault | dark | Private bank: deep green, brass, serif |

A theme is one entry in `THEMES` in `public/archway-themes.js`: CSS variables, the eight category colors, the node surface, an optional single edge color, an optional sheet background, and a few CSS rules. A theme can also give the diagram its own palette, separate from the panels (`canvasVars` and `panel`), as Blueprint does. A customer theme is one more entry. Themes also work when the page is opened straight from disk.

Known limits: a node you colored by hand keeps its color in every theme, the PDF report uses its own light or dark styling, and the legend keeps its saved colors in the two single-ink themes (Redline and Blueprint).

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `OPENAI_API_KEY` | none | Required for AI drafting |
| `APP_PASSCODE` | none | If set, the page asks for it once and every AI call must carry it |
| `ARCHWAY_AGENT_MODEL` | `gpt-6.2-sol` | Model for Draft + check |
| `ARCHWAY_DRAFT_MODEL` | `gpt-6.2-sol` | Model for Draft. A cheaper tier is worth trying once the evals run |
| `ARCHWAY_REASONING_EFFORT` | unset | Sent with one-shot drafts if set, for example `low` |
| `ARCHWAY_DRAFT_RETRIES` | `1` | How many times an invalid one-shot draft is sent back with its errors. Evals use 0 |
| `ARCHWAY_TRACING` | off | `1` turns Agents SDK tracing on |
| `OPENAI_API_KEY_EVALS` | none | Used by the eval runner in place of the main key |

## If the first live call fails

- **Model not found.** Set `ARCHWAY_AGENT_MODEL` and `ARCHWAY_DRAFT_MODEL` to a model your project can use.
- **Schema rejected.** The API returns the reason. It is almost always one field the strict mode does not accept; send me the message.
- **The agent stops after one round.** That is a prompt issue. The round lines in the assistant show what it saw.

## Deploy to Vercel (after it works locally)

```powershell
npx vercel
```

Then, in the Vercel project settings, add `OPENAI_API_KEY` and `APP_PASSCODE` as environment variables and redeploy. `vercel.json` sets the function time limits and tells Vercel to bundle `public/index.html` with the functions, because the server reads the rules from it. That bundling setting has not been verified on a real deployment.

## Not in this version

- Costs and budget on systems and integrations.
- Risk acceptance: recording who accepted an unsafe design, when and why, and alerting the next approver.
- Sign-in, roles, saved versions, approvals and the audit log.
- The image import still calls Anthropic's API from the browser with a key typed into the page. Avoid showing that panel until it moves to the server.
- Agent Ops still lists `openai/gpt-4.1`, and "Brand from a company URL" still calls Clearbit's retired logo API.
