# Archway Assistant

A small chat app that shows Archway's verdict as live cards. You describe a system in plain words; it asks the Archway app (`../app`) to draft and check a design, then shows the health score, the findings and what was drawn.

Archway's rule engine is the only grader. This app never scores anything: every number and finding title on screen is copied by code from Archway's result (`src/lib/archway/answer.ts`).

It is built on [OpenUI](https://openui.com)'s self-hosted starter with the Vercel AI SDK backend. `openui create` only produces the OpenUI Cloud starter, which needs an OpenUI key, so this folder was laid down from `templates/openui-self-hosted` plus its `vercel-ai-sdk` overlay, the same way the CLI applies them. It runs on the `OPENAI_API_KEY` Archway already uses.

## What has and has not been tested

- **Tested:** 18 automated tests (`npm test`); a production build; the preview answer in a real browser (Chrome only) at desktop and phone widths, light and dark, with its score and findings checked against the engine's output.
- **Not tested:** anything that needs a live OpenAI model. That covers the model choosing to call `draft_and_check`, Archway's own draft-and-check run, and the model repeating the returned cards unchanged. Expect the first live run to need prompt tuning (`ARCHWAY_RULES` in `src/app/api/chat/route.ts`).

## Run it on Windows

You need Node.js 22.18 or newer.

```powershell
cd assistant
npm install
npm run dev
```

Open http://localhost:3100. With no key you get **Preview mode**: no model is called, and every message is answered with Archway's built-in template "Salesforce Service + Core Banking" as graded by the real rule engine.

For live answers, start Archway and give both apps a key:

```powershell
# terminal 1: Archway, on port 3000 (see ..\app\README.md)
cd app
npm start

# terminal 2: the assistant, on port 3100
cd assistant
Copy-Item .env.example .env.local
notepad .env.local     # paste your key after OPENAI_API_KEY= and save
npm run dev
```

## How it fits together

| File | Job |
| --- | --- |
| `src/app/api/chat/route.ts` | The chat endpoint. One tool, `draft_and_check`; Preview mode when there is no key. |
| `src/lib/archway/client.ts` | Calls `POST {ARCHWAY_URL}/api/agent` and reads its line-by-line answer. Every failure comes back as a message, never a score. |
| `src/lib/archway/answer.ts` | Turns Archway's result into OpenUI Lang cards. |
| `scripts/build-preview.mjs` | Runs an Archway template through Archway's own pipeline and writes `src/generated/preview-result.json`. |
| `src/app/page.tsx`, `src/lib/starters.tsx` | The chat window and its three starter prompts. |
| `src/lib/theme.ts` | Colour, type and corner tokens for dark and light mode. |
| `src/app/theme.css` | The frosted glass, the soft glow behind it, and the Inter font (served from `src/app/fonts`, no call to Google Fonts). |

## Look and feel

Minimal and high contrast in both modes: near-black or near-white surfaces, hairline borders, small corners, one typeface (Inter). Frosted glass is kept for what marks a section: the result cards, the top bar and the message box. The accent pair (teal and blue) comes from Archway's own arch mark.

Glass needs something behind it, so two soft pools of those colours sit fixed behind the conversation. Where the browser cannot blur, or the person has asked their system to reduce transparency, the same surfaces turn solid.

## Commands

```powershell
npm test               # client and card tests
npm run preview:data   # rebuild the preview result after changing a rule in ..\app
npm run generate       # rebuild the OpenUI library spec (runs before dev automatically)
npm run build          # production build
```

## Limits

- No costs card. Archway's results carry no cost data yet, so there is nothing true to show.
- The cards are a fixed layout. The model can still answer follow-up questions in its own generated UI, but it is told never to state a score or finding that did not come from Archway.
- Preview mode always shows the same template, whatever you type.
- This app's own chat endpoint has no passcode or rate limit. Archway's has both. Add them here before putting this app on a public URL with a key, or anyone with the link can spend it.
