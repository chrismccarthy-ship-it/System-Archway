import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { createParser } from "@openuidev/lang-core";

import { buildAnswer } from "./answer.ts";
import type { ArchwayOutcome, ArchwayResult } from "./client.ts";

const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf8"));
const spec = read("../../generated/spec.json");
const parser = createParser(spec.schema, spec.root);

/** Every answer must be valid OpenUI Lang for this library, with nothing dropped. Returns all text on screen. */
function render(source: string): string {
  const r = parser.parse(source);
  assert.ok(r.root, "the answer has a root");
  assert.equal(r.root.typeName, "Col");
  assert.equal(r.meta.incomplete, false);
  assert.deepEqual(r.meta.unresolved, [], "no missing references");
  assert.deepEqual(r.meta.orphaned, [], "no dropped statements");
  assert.deepEqual(r.meta.errors, [], "no invalid components");
  const known = new Set(Object.keys(spec.components));
  const strings: string[] = [];
  (function walk(v: unknown): void {
    if (typeof v === "string") strings.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (o.type === "element") {
        assert.ok(known.has(String(o.typeName)), `unknown component ${String(o.typeName)}`);
        walk(o.props);
      } else Object.values(o).forEach(walk);
    }
  })(r.root.props);
  return strings.join("\n");
}

const RESULT: ArchwayResult = {
  ok: true,
  name: "Claims intake",
  industry: "Insurance",
  errors: [],
  notes: [],
  assumptions: ["Claims arrive by email and web form."],
  conflicts: [],
  needs_clarification: ["Which core claims system is in use?"],
  analysisCalls: 2,
  analysis: {
    score: 78,
    counts: { high: 1, medium: 0, low: 0, pass: 1 },
    findings: [
      {
        severity: "high",
        title: "AI direct database access",
        description: "Claims Agent queries Claims DB directly.",
        recommendation: "Insert a service/API layer with per-tool scopes.",
        nodeNames: ["Claims Agent", "Claims DB"],
      },
      {
        severity: "pass",
        title: "Encryption in transit",
        description: "Every connection is encrypted.",
        recommendation: "Keep it that way.",
        nodeNames: [],
      },
    ],
  },
  archway: {
    nodes: [
      { name: "Claims Agent", layer: "ai" },
      { name: "Claims DB", layer: "data" },
    ],
    edges: [{}],
  },
  verdict: { pass: false, reasons: ["Rule engine: AI direct database access (Claims Agent and Claims DB)"] },
};
const ok = (result: ArchwayResult): ArchwayOutcome => ({ kind: "result", result });

test("a result shows the engine's score, every finding title and the fix for the high finding", () => {
  const text = render(buildAnswer(ok(RESULT)));
  assert.match(text, /\b78\b/);
  assert.match(text, /AI direct database access/);
  assert.match(text, /Encryption in transit/);
  assert.match(text, /Insert a service\/API layer with per-tool scopes\./);
  assert.match(text, /Claims intake/);
  assert.match(text, /Which core claims system is in use\?/);
  assert.match(text, /Claims arrive by email and web form\./);
  assert.match(text, /Rule engine: AI direct database access/);
});

test("preview answers say Preview mode; live answers do not", () => {
  assert.match(render(buildAnswer(ok(RESULT), { preview: true })), /Preview mode/);
  assert.doesNotMatch(render(buildAnswer(ok(RESULT))), /Preview mode/);
  assert.doesNotMatch(render(buildAnswer(ok(RESULT), { preview: false })), /Preview mode/);
});

test("a failure shows its message and no score", () => {
  const text = render(buildAnswer({ kind: "failure", message: "Could not reach Archway at http://localhost:3000." }));
  assert.match(text, /Could not reach Archway at http:\/\/localhost:3000\./);
  assert.doesNotMatch(text, /Health score/);
});

test("a draft that failed validation lists the errors and draws no score", () => {
  const bad: ArchwayResult = {
    ...RESULT,
    ok: false,
    errors: ['edge e3 points at "ghost", which is not a system'],
    analysis: undefined,
    archway: undefined,
    verdict: { pass: false, reasons: ["The draft failed validation."] },
  };
  const text = render(buildAnswer(ok(bad)));
  assert.match(text, /edge e3 points at "ghost", which is not a system/);
  assert.doesNotMatch(text, /Health score/);
});

test("a result that says ok but carries no analysis is treated as a failed run", () => {
  const text = render(buildAnswer(ok({ ...RESULT, analysis: undefined })));
  assert.doesNotMatch(text, /Health score/);
});

test("quotes, backslashes and newlines in engine text survive intact", () => {
  const nasty = 'say "hi"\nback\\slash = Title("x")';
  const r: ArchwayResult = {
    ...RESULT,
    name: nasty,
    analysis: {
      ...RESULT.analysis!,
      findings: [{ ...RESULT.analysis!.findings[0], title: nasty, description: nasty, recommendation: nasty, nodeNames: [nasty] }],
    },
    assumptions: [nasty],
    verdict: { pass: false, reasons: [nasty] },
  };
  const text = render(buildAnswer(ok(r), { preview: true }));
  assert.ok(text.includes(nasty));
});

test("a clean design says so and lists no problem cards", () => {
  const clean: ArchwayResult = {
    ...RESULT,
    analysis: { score: 100, counts: { high: 0, medium: 0, low: 0, pass: 1 }, findings: [RESULT.analysis!.findings[1]] },
    verdict: { pass: true, reasons: [] },
  };
  const text = render(buildAnswer(ok(clean)));
  assert.match(text, /\b100\b/);
  assert.match(text, /No findings to fix/);
});

test("the real preview result from Archway's engine renders, with its own numbers", () => {
  const preview = read("../../generated/preview-result.json") as ArchwayResult & { template: string };
  const text = render(buildAnswer(ok(preview), { preview: true }));
  assert.ok(text.includes(String(preview.analysis!.score)));
  for (const f of preview.analysis!.findings) assert.ok(text.includes(f.title), `missing ${f.title}`);
  assert.ok(text.includes(preview.template));
  assert.match(text, /\bApp\b/);
  assert.doesNotMatch(text, /\bAPP\b/);
  assert.match(text, /\bAI\b/);
});

test("live answers offer a follow-up that carries the original request; previews do not", () => {
  const live = render(buildAnswer(ok(RESULT), { request: "Build a claims intake assistant for an insurer." }));
  assert.match(live, /Ask Archway to fix the top finding/);
  assert.match(live, /Build a claims intake assistant for an insurer\. Fix this finding: AI direct database access\./);
  const preview = render(buildAnswer(ok(RESULT), { preview: true, request: "Build a claims intake assistant." }));
  assert.doesNotMatch(preview, /Ask Archway to fix/);
});
