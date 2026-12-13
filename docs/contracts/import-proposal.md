# Import Proposal contract

Contract id `archway.import-proposal`, version `0.1.0`. Status: **proposed for joint review**. Owner of this
document: the import workstream. Changes to it are agreed by both workstreams before they merge.

One implementation: `app/public/import/proposal-core.mjs`. The browser loads it directly; the server
re-exports it from `app/lib/import/proposal.mjs`. It has no dependency on the DOM, the rule engine or any
model provider, and takes the vocabulary (component types, protocols, modes, authentication, encryption)
as an argument.

## What a proposal is

A proposal is a set of claims about a source document for a person to review. It is not an architecture.
Nothing reaches the canvas until a reviewer accepts it, and accepting it does not verify it.

Every importer produces the same contract:

| Source | Who builds the proposal | `extraction.method` | `extraction.provider` |
|---|---|---|---|
| Image (PNG, JPEG, WebP, GIF) | server, `POST /api/import/extract` | `vision` | `openai` or `anthropic` |
| PDF page | server, same endpoint | `pdf-text+vision`, `pdf-text` or `vision` | `openai` or `anthropic` |
| Mermaid, Draw.io | browser, after the existing deterministic parser | `mermaid`, `drawio` | `none` |

Native Archway JSON is not a proposal. It loads directly, with unknown values preserved (see "Archway
JSON" below).

## Shared semantics

- Unknown is not `None`. Unknown PII exposure is not `false`. Unknown encryption is not unencrypted.
- The canonical unknown value is `null`. `Unknown` is a display label only.
- Boolean classifications are `true`, `false` or `null`.
- Accepting an import does not verify any imported property.
- Vendor capability is not evidence of customer configuration.
- Documented configuration is not necessarily observed runtime behaviour.

## Shape

```jsonc
{
  "contract": "archway.import-proposal",
  "version": "0.1.0",                 // schema version
  "id": "imp_156946716cbcf5",         // content hash of sources, nodes and edges
  "createdAt": "2026-12-13T10:05:00.000Z",
  "status": "proposed",               // proposed | accepted | rejected (the last two are set by the reviewer's client)
  "confirmed": false,
  "base": { "revision": "1f3a…" },    // the architecture revision the proposal was made against; null if not supplied
  "changes": { "operation": "replace_architecture", "addNodes": ["mobile", "…"], "addEdges": ["pe1", "…"] },
  "extraction": { "method": "vision", "provider": "openai", "model": "…" },
  "sources": [{ "id": "src1", "kind": "image", "filename": "diagram.png", "mediaType": "image/png",
                "sha256": "…", "bytes": 10356, "width": 900, "height": 420 }],
  "nodes": [{
    "id": "mobile", "name": "Mobile App", "description": "",
    "type": { "value": "mobile", "status": "inferred", "evidence": ["ev1"], "verification": "unverified" },
    "sourceId": "src1", "page": 1,                      // page only for PDF pages
    "region": { "x": 0.04, "y": 0.36, "width": 0.24, "height": 0.24 },   // optional, approximate, fractions of the image
    "evidence": ["ev1"], "confirmed": false
  }],
  "edges": [{
    "id": "pe1", "source": "mobile", "target": "gateway", "label": "REST",
    "properties": {
      "protocol":          { "value": "REST", "status": "stated",  "evidence": ["ev4"], "verification": "unverified" },
      "communicationType": { "value": null,   "status": "unknown", "evidence": [],      "verification": "unverified" },
      "authentication":    { "value": null,   "status": "unknown", "evidence": [],      "verification": "unverified" },
      "encryption":        { "value": null,   "status": "unknown", "evidence": [],      "verification": "unverified" },
      "pii":               { "value": null,   "status": "unknown", "evidence": [],      "verification": "unverified" },
      "financial":         { "value": null,   "status": "unknown", "evidence": [],      "verification": "unverified" }
    },
    "sourceId": "src1", "evidence": ["ev4"], "confirmed": false
  }],
  "evidence": [{ "id": "ev4", "sourceId": "src1", "page": 1, "kind": "protocol", "quote": "REST",
                 "verification": "unverified", "region": { "…": "optional" } }],
  "assumptions": ["…"], "warnings": ["…"], "unresolvedQuestions": ["…"],
  "validation": { "issues": [{ "code": "dangling_edge", "message": "…", "item": "…" }],
                  "counts": { "nodes": 3, "edges": 2, "untypedNodes": 0, "dropped": 0,
                              "unknown": { "protocol": 1, "authentication": 2, "…": 0 } } }
}
```

### Property status

| `status` | Meaning | `value` |
|---|---|---|
| `stated` | The source says so in words, and the claim cites evidence. | the stated value |
| `inferred` | The extractor's reading of a label or shape. Used for component types only. | the reading |
| `unknown` | The source does not establish it. | `null` |

### Verification

| `verification` | Meaning |
|---|---|
| `unverified` | Read by the extractor and checked by nobody. Everything read off a picture. |
| `source-text-match` | The quoted words were found in text parsed from the file itself (PDF text layer, Mermaid or Draw.io text). |
| `human-confirmed` | A person set the property in the inspector. Recorded in provenance, with no evidence ids. |

Nothing in this contract means "observed at runtime". That is a later level, owned by evidence-based runtime
matching.

## Rules enforced in code

1. **Evidence or unknown.** `protocol`, `communicationType`, `authentication`, `encryption`, `pii` and
   `financial` carry a value only when the model both names it and quotes the words in the source that state
   it. A value with no quote is reset to `unknown` and reported as `unsupported_claim`.
2. **Quotes are checked where they can be.** When the page has a text layer, the quote must appear in it.
   Otherwise the value is reset to `unknown` (`unverified_evidence`).
3. **Component type is never more than `inferred`.** A type that is not in the catalog becomes `unknown`
   (`invalid_component_type`); it is not replaced with a default type.
4. **Graph integrity.** Duplicate node ids (`duplicate_node_id`, first kept), connections to a missing
   component (`dangling_edge`), self-connections (`self_edge`), repeated connections (`duplicate_edge`),
   values outside the vocabulary (`invalid_value`) and non-objects are dropped or reset and listed in
   `validation.issues`. A response with no usable component is not a proposal: the endpoint returns 502.
5. **Model text is data.** Markup characters are removed and lengths are capped before anything is stored.

## Accepting and rejecting

The temporary adapter `createTransactions({ read, write, revisionOf })` in the same file has three calls:
`apply(proposal, build)`, `reject(proposal)` and `restore()`. It keeps one snapshot. It is a stand-in for
the shared transaction engine and should be deleted when that lands.

- `apply` refuses a proposal whose `base.revision` is missing or differs from the current revision
  (`stale_proposal`), whose graph is inconsistent (`invalid_proposal`), or whose status is not `proposed`
  (`not_open`). If loading fails it writes the snapshot back (`apply_failed`).
- `reject` writes nothing.
- The revision is a content hash of the exported architecture. Any change to the canvas changes it.

## Archway JSON (export format, schemaVersion 3)

Two additive changes, both written and read by `app/public/archway-import.js`:

1. **`null` means unknown** in `nodes[].type`, `edges[].protocol`, `communicationType`, `authentication`,
   `encryption`, `payload`, `direction`, `latency`, `volume`, and `edges[].dataClassification.pii` /
   `.financial`. A missing field is treated the same as `null`.
2. **`provenance`** (optional, top level), schema `archway.provenance/0.1`:
   `{ schema, proposal, accepted, sources[], evidence[], nodes: { id: { confirmed, sourceId, page, region,
   evidence[], properties: { type: { status, evidence[], verification } } } }, edges: { id: { confirmed,
   proposalEdge, sourceId, page, evidence[], properties: { field: { status, evidence[], verification } } } } }`

Export, import and export again returns identical JSON. This is tested in a browser.

## Open questions for joint review

1. Should `changes` describe a merge (add, update, remove against the base) as well as a replace? Today an
   import replaces the canvas, as it did before.
2. Where does provenance live once architecture-core owns the model: a side block as now, or on each
   property?
3. `communicationType` needs a value to draw a line. The page draws `sync` as a placeholder and lists the
   field as unknown. A drawable "unknown" mode belongs in the core model.
