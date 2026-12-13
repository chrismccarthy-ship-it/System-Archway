// Talks to the running Archway app. Archway's rule engine is the only grader: this file
// fetches its verdict and never computes a score of its own.
//
// POST {ARCHWAY_URL}/api/agent { request } answers with one JSON object per line:
//   {"type":"started"} {"type":"round",...} ... then {"type":"final","result":{...}}
//   or {"type":"error","error":"..."}.

export type ArchwayFinding = {
  severity: "high" | "medium" | "low" | "pass";
  title: string;
  description: string;
  recommendation: string;
  nodeNames: string[];
};

export type ArchwayResult = {
  ok: boolean;
  name: string;
  industry: string;
  errors: string[];
  notes?: string[];
  assumptions: string[];
  conflicts: string[];
  needs_clarification: string[];
  analysisCalls?: number;
  analysis?: { score: number; counts: Record<string, number>; findings: ArchwayFinding[] };
  archway?: { nodes: unknown[]; edges: unknown[] };
  verdict: { pass: boolean; reasons: string[] };
  /** Only on the built-in preview result: the Archway template it was made from. */
  template?: string;
};

export type ArchwayOutcome =
  | { kind: "result"; result: ArchwayResult }
  | { kind: "failure"; message: string };

export const DEFAULT_ARCHWAY_URL = "http://localhost:3000";

const failure = (message: string): ArchwayOutcome => ({ kind: "failure", message });

/** Read Archway's line-by-line answer. The last `final` or `error` line decides the outcome. */
export function parseAgentStream(body: string): ArchwayOutcome {
  let outcome: ArchwayOutcome | null = null;
  for (const raw of body.split("\n")) {
    const text = raw.trim();
    if (!text) continue;
    let event: { type?: string; result?: ArchwayResult; error?: unknown };
    try {
      event = JSON.parse(text);
    } catch {
      continue; // a line cut off mid-write
    }
    if (event?.type === "final" && event.result && typeof event.result === "object") {
      outcome = { kind: "result", result: event.result };
    } else if (event?.type === "error") {
      outcome = failure(String(event.error ?? "Archway reported an error."));
    }
  }
  return outcome ?? failure("Archway's run ended without a result.");
}

/** Ask Archway to draft and check a design. Never throws: every problem comes back as a failure. */
export async function draftAndCheck(
  request: string,
  opts: { signal?: AbortSignal; fetchImpl?: typeof fetch; baseUrl?: string; passcode?: string } = {},
): Promise<ArchwayOutcome> {
  const baseUrl = (opts.baseUrl ?? process.env.ARCHWAY_URL ?? DEFAULT_ARCHWAY_URL).replace(/\/+$/, "");
  const passcode = opts.passcode ?? process.env.ARCHWAY_PASSCODE;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (passcode) headers["x-archway-passcode"] = passcode;

  let res: Response;
  try {
    res = await (opts.fetchImpl ?? fetch)(`${baseUrl}/api/agent`, {
      method: "POST",
      headers,
      body: JSON.stringify({ request }),
      signal: opts.signal,
    });
  } catch {
    return failure(`Could not reach Archway at ${baseUrl}. Start the Archway app, or set ARCHWAY_URL to where it runs.`);
  }

  let body: string;
  try {
    body = await res.text();
  } catch {
    return failure(`Archway at ${baseUrl} stopped answering part-way through.`);
  }

  if (!res.ok) {
    try {
      const json = JSON.parse(body) as { error?: unknown };
      if (json?.error) return failure(String(json.error));
    } catch {
      // not JSON: fall through to the status line
    }
    return failure(`Archway answered with HTTP ${res.status}.`);
  }
  return parseAgentStream(body);
}
