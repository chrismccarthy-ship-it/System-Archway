# Archway Assistant: design

Date: 2026-12-12. Approved by Chris in chat ("Yes and preview it here").

## Intent

See what generative UI adds to Archway without starting a third version of the app. Chris types a system in plain words and gets Archway's own verdict back as live cards instead of text.

## Goals

- A small chat app, scaffolded with OpenUI, in an `assistant` folder beside `app`.
- It calls Archway's existing draft-and-check endpoint (`POST /api/agent`) and shows the score, the findings and the systems it drew as cards.
- Archway's rule engine stays the only grader. The assistant never scores anything itself.
- It can be previewed without a key.

## Non-goals

- No change to the canvas, the Agent Ops page or anything under `app/`.
- No costs card yet. Archway's results carry no cost data today (budgeting is a roadmap item), so there is nothing true to show.
- No deployment and no push in this piece of work.

## Anti-goals

- A second copy of the rules, or a number on screen that did not come from the engine.
- A preview that passes off canned output as a live model answer.

## Constraints

- The Archway endpoints refuse to run without `OPENAI_API_KEY`, and this workspace has none and cannot reach OpenAI.
- Chris deploys on Vercel and already uses an OpenAI key for Archway.

## Approaches

1. **Separate assistant app that calls Archway's endpoint (picked).** New Next.js app from `openui create`, self-hosted template, Vercel AI SDK backend. One tool, `draft_and_check`, calls Archway. Cheap to throw away, zero risk to the canvas.
2. **Rebuild the canvas on the OpenUI scaffold.** Rejected: it is a third Archway, against the decision to keep building on the zip version.
3. **Embed OpenUI's renderer in the existing HTML pages.** Possible later through OpenUI's browser bundle, but it couples an experiment to the working app before it has earned its place.

Chris picked 1 by approving the design as stated.

## Design

- `assistant/` is a standalone Next.js app. `ARCHWAY_URL` (default `http://localhost:3000`) points at the running Archway app; `ARCHWAY_PASSCODE` is sent as `x-archway-passcode` when set.
- The chat route gives the model one tool, `draft_and_check(request)`. It posts to `/api/agent`, reads the streamed lines to the `final` event and returns score, grade, findings, nodes, edges, notes and rounds.
- The system prompt tells the model to call the tool for any design request and to present the result with the library's cards, copying numbers and finding titles as returned.
- **Preview mode (Claude's call).** With no `OPENAI_API_KEY`, the route does not call a model. It grades one built-in Archway template with the real rule engine (through `app/lib/engine.mjs`) and returns a fixed OpenUI Lang answer filled with that real result. The answer is labelled "Preview mode" on screen. With a key, this path is never taken.

## Left to the builder

- Card layout and which library components to use.
- How the preview finds the engine (import from `../app/lib` or a small local endpoint).
- Tests: the tool's parsing of the endpoint stream, and the preview answer builder.
