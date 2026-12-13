import assert from "node:assert/strict";
import { test } from "node:test";

import { draftAndCheck, parseAgentStream, type ArchwayResult } from "./client.ts";

const RESULT: ArchwayResult = {
  ok: true,
  name: "Claims intake",
  industry: "Insurance",
  errors: [],
  assumptions: [],
  conflicts: [],
  needs_clarification: [],
  analysis: { score: 78, counts: { high: 1, medium: 0, low: 0, pass: 4 }, findings: [] },
  verdict: { pass: true, reasons: [] },
};

const line = (o: unknown) => JSON.stringify(o) + "\n";

test("a stream with rounds and a final event returns the final result", () => {
  const body =
    line({ type: "started" }) +
    line({ type: "round", round: 1, score: 56 }) +
    line({ type: "round", round: 2, score: 78 }) +
    line({ type: "final", result: RESULT });
  assert.deepEqual(parseAgentStream(body), { kind: "result", result: RESULT });
});

test("an error event is a failure carrying Archway's own message", () => {
  const out = parseAgentStream(line({ type: "started" }) + line({ type: "error", error: "boom" }));
  assert.deepEqual(out, { kind: "failure", message: "boom" });
});

test("a stream with no final event is a failure, not a score", () => {
  const out = parseAgentStream(line({ type: "started" }) + line({ type: "round", round: 1 }));
  assert.equal(out.kind, "failure");
  assert.match(out.kind === "failure" ? out.message : "", /ended without a result/);
});

test("blank and half-written lines are ignored", () => {
  const body = line({ type: "started" }) + "\n" + line({ type: "final", result: RESULT }) + '{"type":"rou';
  assert.equal(parseAgentStream(body).kind, "result");
});

test("an empty body is a failure", () => {
  assert.equal(parseAgentStream("").kind, "failure");
});

test("Archway not running: the failure names the address it tried", async () => {
  const out = await draftAndCheck("draw a bank", {
    baseUrl: "http://localhost:3999",
    fetchImpl: async () => {
      throw new TypeError("fetch failed");
    },
  });
  assert.equal(out.kind, "failure");
  assert.match(out.kind === "failure" ? out.message : "", /http:\/\/localhost:3999/);
});

test("a 503 JSON error is passed on as Archway wrote it", async () => {
  const out = await draftAndCheck("draw a bank", {
    fetchImpl: async () =>
      new Response(JSON.stringify({ ok: false, error: "The server has no OpenAI API key configured." }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }),
  });
  assert.deepEqual(out, { kind: "failure", message: "The server has no OpenAI API key configured." });
});

test("a non-JSON error page is reported with its status", async () => {
  const out = await draftAndCheck("draw a bank", {
    fetchImpl: async () => new Response("<html>Bad gateway</html>", { status: 502 }),
  });
  assert.equal(out.kind, "failure");
  assert.match(out.kind === "failure" ? out.message : "", /502/);
});

test("it posts the request to /api/agent and sends the passcode only when given", async () => {
  const seen: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(url), init: init ?? {} });
    return new Response(line({ type: "final", result: RESULT }), { status: 200 });
  }) as typeof fetch;

  const a = await draftAndCheck("draw a bank", { fetchImpl, baseUrl: "http://archway.test/" });
  const b = await draftAndCheck("draw a bank", { fetchImpl, baseUrl: "http://archway.test", passcode: "s3cret" });

  assert.equal(a.kind, "result");
  assert.equal(b.kind, "result");
  assert.equal(seen[0].url, "http://archway.test/api/agent");
  assert.equal(seen[0].init.method, "POST");
  assert.deepEqual(JSON.parse(String(seen[0].init.body)), { request: "draw a bank" });
  const h0 = new Headers(seen[0].init.headers);
  const h1 = new Headers(seen[1].init.headers);
  assert.equal(h0.has("x-archway-passcode"), false);
  assert.equal(h1.get("x-archway-passcode"), "s3cret");
});
