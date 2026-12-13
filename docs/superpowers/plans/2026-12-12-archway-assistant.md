# Archway Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A small OpenUI chat app in `assistant/` that shows Archway's own draft-and-check result as live cards, previewable without a key.

**Architecture:** A Next.js app from OpenUI's self-hosted starter with the Vercel AI SDK overlay. One tool posts to Archway's `/api/agent`; a pure function turns the result into OpenUI Lang, so every number on screen is copied from the engine by code, not by the model. With no key, the route streams that same answer built from a result the real engine produced at build time.

**Tech Stack:** Next.js 16, React 19, `ai` 7, `@ai-sdk/openai` 4, `@openuidev/react-ui`, `@openuidev/intelligent-ui-library`, `@openuidev/lang-core`, zod 4, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-12-archway-assistant-design.md`

## Global Constraints

- Nothing under `app/` changes.
- No score, count or finding title is written by hand or by the model; all come from an Archway result object.
- Preview answers carry the words `Preview mode` on screen.
- `ARCHWAY_URL` defaults to `http://localhost:3000`; `ARCHWAY_PASSCODE`, when set, is sent as `x-archway-passcode`.
- `openui create` only makes the OpenUI Cloud starter (needs a `THESYS_API_KEY`). This plan applies the self-hosted starter and its `vercel-ai-sdk` overlay by hand, the way the CLI applies overlays, so the app runs on the `OPENAI_API_KEY` Chris already uses.
- No commits or pushes in this piece of work.

## Review Focus

1. Archway is not running (connection refused): the answer says so and names `ARCHWAY_URL`; no score is shown.
2. Archway answers 401, 429 or 503 with `{ok:false,error}`: the error text is shown as returned.
3. The stream ends with an `error` event, or with no `final` event: reported as a failed run, not as a score of 0.
4. The result has `ok:false` (draft failed validation): the errors are listed and no score card is drawn.
5. Finding text contains double quotes, backslashes or newlines: the OpenUI Lang still parses.

---

### Task 1: Starter in `assistant/`

**Files:** Create `assistant/**` from `templates/openui-self-hosted` plus `overlays/vercel-ai-sdk` (copy overlay `src/` over the base, merge the manifest's `packageJson`, delete `src/agent.ts` and `overlays/`, rename `gitignore` to `.gitignore`, set package name `archway-assistant`, dev port 3100).

- [ ] Step 1: Copy and merge as above.
- [ ] Step 2: `npm install` in `assistant/`.
- [ ] Step 3: Run `npx tsc --noEmit`. Expected: no errors.

### Task 2: Archway client

**Files:** Create `assistant/src/lib/archway/client.ts`, test `assistant/src/lib/archway/client.test.ts`.

**Interfaces — Produces:**
- `type ArchwayFinding = { severity: 'high'|'medium'|'low'|'pass'; title: string; description: string; recommendation: string; nodeNames: string[] }`
- `type ArchwayResult = { ok: boolean; name: string; industry: string; errors: string[]; notes?: string[]; assumptions: string[]; conflicts: string[]; needs_clarification: string[]; analysisCalls?: number; analysis?: { score: number; counts: Record<string, number>; findings: ArchwayFinding[] }; archway?: { nodes: unknown[]; edges: unknown[] }; verdict: { pass: boolean; reasons: string[] } }`
- `type ArchwayOutcome = { kind: 'result'; result: ArchwayResult } | { kind: 'failure'; message: string }`
- `parseAgentStream(body: string): ArchwayOutcome`
- `draftAndCheck(request: string, opts?: { signal?: AbortSignal; fetchImpl?: typeof fetch; baseUrl?: string; passcode?: string }): Promise<ArchwayOutcome>`

- [ ] Step 1: Write failing tests: a body with `started`, two `round` lines and a `final` line returns `kind:'result'` with that result; a body ending in `{"type":"error","error":"boom"}` returns failure `boom`; a body with no `final` returns failure containing `ended without a result`; a blank or half-written last line is ignored; `draftAndCheck` with a `fetchImpl` that throws returns failure containing the base URL; a 503 JSON `{ok:false,error:"The server has no OpenAI API key configured."}` returns failure with that text; the passcode header is sent only when given.
- [ ] Step 2: Run `node --test src/lib/archway/client.test.ts`. Expected: FAIL, module not found.
- [ ] Step 3: Implement both functions. `draftAndCheck` never throws.
- [ ] Step 4: Run the tests. Expected: PASS.

### Task 3: Answer builder

**Files:** Create `assistant/src/lib/archway/answer.ts`, test `assistant/src/lib/archway/answer.test.ts`.

**Interfaces — Consumes:** `ArchwayOutcome` from Task 2. **Produces:** `buildAnswer(outcome: ArchwayOutcome, opts?: { preview?: boolean; request?: string }): string` returning OpenUI Lang whose root is `Col`.

- [ ] Step 1: Read the library spec in `src/generated/spec.json` and choose the components (score and counts, findings grouped by severity with recommendation, systems drawn, assumptions/conflicts/questions, verdict reasons).
- [ ] Step 2: Write failing tests: for a result with score 78 and findings titled `AI direct database access` (high) and `Encryption in transit` (pass), the output contains `78`, both titles and the high finding's recommendation; `preview:true` adds `Preview mode`, `preview:false` does not; a failure outcome contains its message and no score; `ok:false` lists `errors` and no score; a finding whose description is `say "hi"\nback\\slash` still parses. Every case is parsed with `@openuidev/lang-core`'s parser against the library and must report no errors.
- [ ] Step 3: Run `node --test src/lib/archway/answer.test.ts`. Expected: FAIL.
- [ ] Step 4: Implement `buildAnswer` with one string-escaping helper used for every interpolated value.
- [ ] Step 5: Run the tests. Expected: PASS.

### Task 4: Preview result from the real engine

**Files:** Create `assistant/scripts/build-preview.mjs`, output `assistant/src/generated/preview-result.json`; add script `"preview:data"` to `assistant/package.json`.

- [ ] Step 1: The script imports `../../app/templates/build.mjs` (`ALL`, `toDraft`) and `../../app/lib/pipeline.mjs` (`finalize`), runs the Salesforce template that carries the accepted HIGH finding, drops `draft`, and writes the JSON with `mode:"preview"`, `template` (its name) and `rounds:[]`.
- [ ] Step 2: Run `npm run preview:data`. Expected: file written; printed score equals `app`'s own `npm run templates -- --check` score for that template.

### Task 5: Route, prompt and page

**Files:** Modify `assistant/src/app/api/chat/route.ts`, `assistant/src/app/page.tsx`, `assistant/src/lib/starters.tsx`; delete `assistant/src/lib/tools/get-weather.ts`; create `assistant/.env.example`, rewrite `assistant/README.md`.

**Interfaces — Consumes:** `draftAndCheck`, `buildAnswer`.

- [ ] Step 1: Tool `draft_and_check({ request: string })` returns `{ answer_openui: buildAnswer(outcome, { request }) }`. Add a prompt rule: for any request to design, draft or check a system, call the tool, then reply with `answer_openui` exactly, changing nothing.
- [ ] Step 2: When `OPENAI_API_KEY` is empty, skip the model and stream `buildAnswer({kind:'result', result: previewResult}, { preview: true })` as the assistant's text, through the same UI message stream the page already decodes.
- [ ] Step 3: Page: agent name `Archway Assistant`, welcome title `Describe a system. Archway grades it.`, three Archway starters taken from `app/README.md`'s "Try these".
- [ ] Step 4: `npx tsc --noEmit` and `npm run build`. Expected: both pass.

### Task 6: See it running

- [ ] Step 1: Start `npm run dev` on port 3100 with no key. Open it in headless Chrome, send the first starter, wait for the answer.
- [ ] Step 2: Check the page shows `Preview mode`, the score from `preview-result.json` and its HIGH finding title, with no console errors. Screenshot light and dark, desktop and phone width.
- [ ] Step 3: Stop the dev server by its process id.
