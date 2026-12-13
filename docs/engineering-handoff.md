# Engineering handoff

Shared by both assistants. Each workstream keeps its own section current. Newest entry first within a
section.

---

## Import and extraction workstream (Claude)

### 2026-12-13: server-side extraction, Import Proposal, unknown values, PDF

Branch `claude/import-proposal`, cut from `claude/archway-assistant` at `3c6ffbc`. Not merged anywhere.

#### What changed for a user

- The import dialog no longer asks for an API key. An image or a PDF page is sent to the Archway server,
  which calls the model. The dialog names the provider and model before anything is sent.
- Every import (image, PDF, Mermaid, Draw.io) now ends in a review screen. **Accept** replaces the canvas
  and can be undone. **Reject** changes nothing. A proposal made against an older canvas is refused.
- Imported items are marked unconfirmed. Anything the source does not state shows as **Unknown** on the
  canvas, in the inspector and as `null` in exported JSON.
- Exported JSON carries a `provenance` block: sources, evidence, and per-property status.
- PDF is a new format: pick a page, it becomes the tracing underlay, and it is read from its text layer and
  its picture together.

#### Decisions

See `docs/architecture-decisions/0001-server-side-import-extraction.md` and
`docs/contracts/import-proposal.md`. In short: closed-by-default endpoint; OpenAI by default, Anthropic by
server setting, no fallback; evidence or unknown, enforced in code; `null` is the canonical unknown;
temporary snapshot adapter for accept, reject and undo; no scoring changes.

#### Files

New:

| File | Purpose |
|---|---|
| `app/api/import/extract.mjs` | The endpoint. Access control, rate limit, error mapping. `createHandler()` takes a provider for tests. |
| `app/lib/import/media.mjs` | Upload validation: signatures, sizes, pixel dimensions, strict base64, body limit. |
| `app/lib/import/extract.mjs` | Orchestration, the model instructions and the model answer schema. |
| `app/lib/import/providers.mjs` | Provider adapters (OpenAI Responses API, Anthropic Messages API over fetch). |
| `app/lib/import/pdf.mjs` | Native PDF text extraction with pdf.js. |
| `app/lib/import/proposal.mjs` | Re-export of the contract for the server. |
| `app/public/import/proposal-core.mjs` | The contract: validation, deterministic-parser path, proposal to Archway JSON, unknown bookkeeping, temporary transaction adapter. Runs in browser and Node. |
| `app/public/archway-import.js` | The import experience in the page: disclosure, review, accept, reject, undo, Unknown in canvas and inspector, lossless export and import. |
| `app/public/vendor/pdfjs/` | pdf.js browser build 6.5.438, unmodified, with its Apache-2.0 LICENSE. |
| `app/evals/import/score.mjs`, `run.mjs` | Scorer for the acceptance metrics and a live baseline runner. |
| `app/test/import.test.mjs` | 29 unit tests. |
| `app/test/e2e/import.e2e.mjs` | 12 browser steps against the real page and endpoint with a fake provider. |
| `app/test/fixtures/import/` | One diagram as PNG, JPEG, WebP and GIF; `architecture.pdf` (text layer, 2 pages); `scanned.pdf` (no text); `diagram.mmd`; `diagram.drawio`; `archway-with-unknowns.json`; two gold files. |
| `docs/contracts/import-proposal.md`, `docs/architecture-decisions/0001-…md`, this file | Shared documents. |

Changed:

| File | Change |
|---|---|
| `app/public/index.html`, `archway.html` | Same edit in both, so the inline scripts stay byte-identical. Removed `aiExtract()`, the API key and model fields and the direct provider call. Draw.io and Mermaid results go to `ArchwayImport.proposeGraph()`. PDF and GIF accepted by the file picker. Hooks to `window.ArchwayImport`. No change to `runAnalysis`, `serialize`, `deserialize`, `importGraph` or the catalog. `app/public/index.html` also loads `archway-import.js`. |
| `app/lib/http.mjs` | `rateLimited()` takes an optional `bucket`. Existing callers are unaffected. |
| `app/api/health.mjs` | Adds `import: { enabled, locked, provider, model, imageTypes, pdf, maxFileBytes, maxPdfPages }`. |
| `app/server.mjs` | Registers the route; serves `.mjs`. |
| `app/vercel.json` | Function entry for `api/import/extract.mjs`. |
| `app/.env.example` | Import settings. |
| `app/package.json`, `package-lock.json` | Dependencies and scripts below. |

Licensing notices were not touched. `LICENSE` is unchanged.

#### New dependencies

| Package | Version | License | Where | Why |
|---|---|---|---|---|
| `pdfjs-dist` | 6.5.438 (exact) | Apache-2.0 | server dependency, and vendored browser build | PDF text extraction; page rendering in the browser. Needs Node 22.13 or later. |
| `playwright-core` | ^1.63.0 | Apache-2.0 | devDependency | Browser test only. Downloads no browser; uses installed Chrome. |

New scripts: `npm run test:e2e`, `npm run evals:import`, `npm run vendor:pdfjs`.

#### Tests executed and actual results

Run on 2026-12-13, Node 22.23.5, Google Chrome via playwright-core 1.63.0.

| Command | Result |
|---|---|
| `npm test` before any change | 29 passed, 0 failed |
| `npm test` after | **58 passed, 0 failed** (29 existing, 29 new) |
| `npm run test:e2e` | **12 of 12 steps passed** |

The existing engine tests still pass, including bank template score 69 and the 25-template layout golden,
so the page edits did not change the rule engine's output.

What the new tests cover: closed endpoint without a passcode; wrong, missing and correct passcode; method;
separate rate limit; successful image extraction; all four image formats and PDF; SVG, mislabelled,
non-image, bad base64 and empty uploads; oversized file, request and pixel size; malformed model output in
six shapes with one repair attempt; provider failure without leaking its body and without a second
provider; duplicate ids, dangling, self and duplicate connections, invalid type and value; unknown
authentication, encryption, protocol and PII; missing fields; unsupported claims reset; "None" kept distinct
from unknown; PDF text plus picture, text only, scanned page, page limits, damaged PDF; instructions inside
a document; Mermaid and Draw.io through the contract; lossless export and import; rejected, accepted,
undone, stale and invalid proposals; both provider adapters; no credential or provider URL in any file
served to the browser; the scorer.

**Not tested: a live model call.** This environment has no provider key and cannot reach a provider. The
OpenAI request shape was checked against the installed SDK's type definitions (openai 7.72.0) and through a
fake client. The Anthropic adapter was checked through a fake `fetch` only. Neither has made a real request.
**Not tested: a Vercel deployment.**

#### Acceptance metrics

| Metric | Target | Status |
|---|---|---|
| Component extraction precision | ≥ 95% | **Not measured.** Needs live model calls. Scorer and two labelled fixtures are in place. |
| Component extraction recall | ≥ 90% | Not measured, same reason. |
| Relationship F1 | ≥ 90% | Not measured, same reason. |
| Fabricated security configurations | 0 | Enforced in code for unsupported claims (tested). A model that invents a value **and** a matching quote for a picture cannot be caught by code; only a text layer allows that check. |
| Invalid relationships committed | 0 | Enforced and tested (validator, then `checkProposal` again at apply time). |
| Architecture changes after rejection | 0 | Tested in unit tests and in the browser. |
| Browser-exposed provider credentials | 0 | Tested by scanning every served file and by watching browser requests. |
| Supported formats with regression fixtures | 100% | PNG, JPEG, WebP, GIF, PDF, Mermaid, Draw.io, Archway JSON: 8 of 8. |

To take the baseline: `OPENAI_API_KEY=… npm run evals:import`. The five financial-services benchmark
scenarios need to be added as fixture pairs (`<name>.png` plus `<name>.gold.json`) in
`app/test/fixtures/import/`.

#### Known limitations

1. **Scoring ignores unknowns.** The rule engine reads an unknown as nothing wrong: no authentication,
   encryption or PII finding fires, the score stays high, and "PII masked before the model" can still pass.
   The page shows the unknown count separately and says the score is incomplete. Owner: scoring workstream.
2. **The canvas holds placeholders, not `null`.** In page state an unknown protocol, authentication or
   encryption is the string `Unknown`; unknown PII and financial are `null`; an unknown communication type is
   drawn as `sync`; an unknown component type is drawn as `custom-app`. A list on each item (`unk`) records
   which fields are really unknown, and export writes `null`. Four or more untyped components will trigger
   the existing low-severity "Custom build concentration" finding. The core model should hold `null`.
3. **Component type cannot be corrected in the inspector.** The page has no type control. An untyped
   imported component stays untyped unless it is replaced.
4. **Import replaces the canvas.** There is no merge.
5. **Request size.** One request is capped at 4.4 MB and one file at 3 MB, because Vercel refuses larger
   request bodies (4.5 MB, from memory; confirm against current Vercel documentation). A PDF near 3 MB plus
   its page picture will be refused. Larger files need direct-to-storage upload.
6. **One PDF page per import in the page.** The endpoint accepts up to 3.
7. **The strict text-layer check can discard true values.** If a PDF page has a text layer but its diagram
   is an embedded picture, a value read from the picture is reset to unknown because its quote is not in the
   text. This is deliberate and is reported to the reviewer.
8. **Rate limit and undo are in memory.** The rate limit is per server instance, as for the other
   endpoints. Undo covers the last accepted import and is lost on reload.
9. **Image regions are approximate** and are stored but not yet drawn on the underlay.
10. **The standalone `archway.html`** has no server, so it no longer extracts images or imports Mermaid and
    Draw.io (it says so), and its JSON loader still fills defaults because it does not load
    `archway-import.js`. Decision needed: retire it, or point it at the app.
11. **`importGraph()` is still in the page** and still assigns defaults, but nothing calls it now.
12. **Google Fonts.** The page loads fonts from Google, as before. No upload goes there.

#### For integration: defaulting and coercion still in the codebase

These assign a value where the source gave none. None was changed here.

| Where | What it does |
|---|---|
| `app/public/index.html` `E()` (line 915) | Edge factory defaults: `auth 'OAuth 2.0'`, `enc 'TLS 1.3'`, `payload 'JSON'`, `latency '~120 ms'`, `pii false`, `fin false`. |
| same, `deserialize()` | `protocol \|\| 'REST'`, `communicationType \|\| 'sync'`, `authentication \|\| 'OAuth 2.0'`, `payload \|\| 'JSON'`, `encryption \|\| 'TLS 1.3'`, `!!pii`, `!!financial`, `type \|\| 'custom-app'`. Counteracted at runtime by the wrapper in `archway-import.js`; the function itself is unchanged. |
| same, `makeEdge()` | A hand-drawn connection gets `OAuth 2.0` (or `MFA`) and an inferred protocol. |
| same, `importGraph()` | `OAuth 2.0`, inferred protocol, `async` for dashed lines. Now unused. |
| same, `inferProto()`, `mapLabelToType()` | Protocol guessed from endpoint types; type guessed from a label, with `custom-app` as the fallback. |
| `app/lib/normalize.mjs` `validateDraft()` | Requires every edge to carry an authentication and encryption value from a closed list with no unknown, so a model draft cannot say "unknown". |
| same, `toArchwayJson()` | `payload 'JSON'` (or `—` for Human), `direction 'Request / Response'`, `latency '—'`, `volume '—'`. |
| same, `fromArchwayJson()` | `!!pii`, `!!financial`, `label \|\| ''`, `description \|\| ''`: `null` becomes `false`. |
| `app/lib/schema.mjs` | `AUTH` and `ENCRYPTION` enums have no unknown; `pii` and `financial` are plain booleans. |
| `app/evals/run.mjs` line 53 | `if (!e.encryption) e.encryption = 'TLS 1.3'` on the baseline builder's output. |
| `app/templates/build.mjs` lines 35–36 | `authentication \|\| 'OAuth 2.0'` (or `Biometric / MFA`), `encryption \|\| 'TLS 1.3'`. |
| `app/public/archway-import.js` | Third copy of the AUTH and ENCRYPTION lists (with `schema.mjs` and the inspector). |

#### Requests to the architecture-core workstream

1. Review `docs/contracts/import-proposal.md`, in particular `changes`, where provenance lives, and a
   drawable unknown communication type.
2. Give the model `null` for unknown and tri-state classifications, then delete the placeholder bookkeeping
   (`unknownPlan`, `canonicalize`, the `unk` lists and the `serialize` and `deserialize` wrappers).
3. Replace `createTransactions()` with the shared transaction engine. The import code calls only `apply`,
   `reject`, `restore`, `canRestore` and `revision`.
4. Expose the vocabulary from architecture-core. The import code reads it in one place on the server
   (`defaultVocabulary()` in `api/import/extract.mjs`) and one in the page (`vocabulary()`).
5. Scoring: unknown controls as evidence gaps, not passes and not failures.
6. Evidence and review requirements for PDF import and the review screen are yours to define; the fields
   above are a first proposal.

#### Not started

- Guided discovery (turning evidence gaps into follow-up questions, including by voice). The contract is
  ready for it: every gap is a property with `status: unknown`, `unresolvedQuestions` carries the
  extractor's own questions, and an answer lands as `human-confirmed`.
- Merge imports, multi-page PDF in the page, region highlighting on the underlay, live baseline.
