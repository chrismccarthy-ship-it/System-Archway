# ADR 0001: Server-side import extraction and the Import Proposal

Date: 2026-12-13. Status: accepted by the product owner; contract details open for joint review.

## Context

The import dialog read images by calling a model provider straight from the browser with an API key the
user pasted in. Every importer (AI, Mermaid, Draw.io, native JSON) put its result on the canvas at once and
stamped each connection with OAuth 2.0, TLS 1.3, usually REST, a JSON payload and "no PII".

## Decisions

1. **Extraction runs on the server** at `POST /api/import/extract`. The browser holds no provider key and
   calls no provider.
2. **The endpoint is closed by default.** It needs `APP_PASSCODE`. `ARCHWAY_IMPORT_ALLOW_OPEN=1` opens it
   for a developer's own machine. It has its own rate-limit bucket (10 per 10 minutes per address).
3. **Providers sit behind one adapter** (`app/lib/import/providers.mjs`). OpenAI is the default because the
   server already holds that key; Anthropic is selected with `ARCHWAY_IMPORT_PROVIDER=anthropic`. A failure
   is reported; there is no fallback to another provider. The page names the provider and model before
   anything is sent. The model is given no tools, so it cannot pass an upload to a third party.
4. **Every import returns an Import Proposal** (`docs/contracts/import-proposal.md`). Nothing is applied
   until a reviewer accepts.
5. **Unknown is `null`.** Security and classification properties are stated with evidence, or unknown.
6. **Deterministic parsers are kept** and their output goes through the same proposal and review.
7. **Accept and reject use a temporary snapshot adapter** behind three calls, to be replaced by the shared
   transaction engine.
8. **Scoring is not changed here.**
9. **Uploads are validated by content**, not by declared type: signature, size, pixel dimensions, strict
   base64. SVG is refused for extraction.

## PDF: native text against page rendering

| Approach | What it gives | Cost | Decision |
|---|---|---|---|
| Native text extraction on the server (pdf.js, `getTextContent`) | Exact words with page numbers, and a text layer the server can check model quotes against. No model needed to read labels. | One pure-JavaScript dependency. Sees nothing in a scanned page or in a diagram embedded as a picture, and gives no arrows. | **Used.** |
| Page rendered in the browser (pdf.js canvas) | The picture: boxes, arrows, layout. Needed anyway for the tracing underlay. | 1.7 MB of vendored script, loaded only when a PDF is chosen. | **Used**, sent with the text. |
| Page rendered on the server | Same picture without trusting the client. | Needs a canvas library with native code; poor fit for a serverless function. | Not used. |
| Provider-native PDF input | No parsing on our side. | Sends the whole document, not the chosen page; ties the contract to a provider feature; no text layer of our own to verify against. | Not used. |

Result: a PDF page is read from its text layer **and** its picture (`pdf-text+vision`). Text alone works
(`pdf-text`). A page with no text layer needs its picture and is marked as read from the picture only. On a
page with a text layer, a security value survives only if its quoted evidence is found in that text.

## Consequences

- An imported diagram arrives mostly "Unknown". That is the intended result.
- Until scoring understands unknown, the rule engine reads an unknown as "nothing wrong here". No
  authentication, encryption or PII finding fires for it, the score stays high, and a pass finding such as
  "PII masked before the model" can still be awarded. That is passing credit by omission and is wrong; the
  fix belongs to the scoring workstream. Meanwhile the page shows the count of unknowns separately and says
  the score is incomplete.
- The standalone `archway.html` no longer extracts or imports diagrams; it has no server to do it safely.
