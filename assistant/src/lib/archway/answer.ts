// Turns Archway's verdict into the cards the chat shows, written in OpenUI Lang.
//
// This is code on purpose. A model asked to "show the score" could mistype it; here every
// number, title and recommendation is copied from the result Archway's rule engine returned.
// Nothing in this file scores, ranks or rewrites a finding.
import type { ArchwayFinding, ArchwayOutcome, ArchwayResult } from "./client.ts";

export type AnswerOptions = {
  /** True when no model ran and the result is Archway's built-in template. Labels the answer. */
  preview?: boolean;
  /** The user's original request, used for the follow-up button in live answers. */
  request?: string;
};

/** The one place a value becomes OpenUI Lang: a double-quoted string with backslash escapes. */
const s = (value: unknown): string => JSON.stringify(String(value ?? ""));
const list = (ids: string[]): string => `[${ids.join(", ")}]`;

/** Collects `name = Expression` statements and prints them with `root` first, so the page fills top-down. */
class Program {
  private lines: string[] = [];
  private n = 0;
  add(expression: string): string {
    const id = `b${++this.n}`;
    this.lines.push(`${id} = ${expression}`);
    return id;
  }
  print(children: string[]): string {
    return [`root = Col(${list(children)})`, ...this.lines].join("\n");
  }
}

const SEVERITY: Record<string, { label: string; color: string }> = {
  high: { label: "High", color: "danger" },
  medium: { label: "Medium", color: "warning" },
  low: { label: "Low", color: "info" },
};
const PROBLEM_ORDER = ["high", "medium", "low"];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const layerLabel = (key: string) => (key === "ai" ? "AI" : key.charAt(0).toUpperCase() + key.slice(1));

function notGraded(p: Program, heading: string, badge: string, lines: string[], footnote: string): string[] {
  const body = lines.length > 1 ? p.add(`List(${list(lines.map(s))})`) : p.add(`Text(${s(lines[0] ?? "")}, "sm")`);
  return [
    p.add(`Title(${s(heading)}, "lg")`),
    p.add(`Card(${list([p.add(`Badge(${s(badge)}, "danger", "triangle-alert")`), body])})`),
    p.add(`Caption(${s(footnote)})`),
  ];
}

function previewBanner(p: Program, result: ArchwayResult): string {
  const template = result.template ?? result.name;
  return p.add(
    `Card(${list([
      p.add(`Badge("Preview mode", "purple", "eye")`),
      p.add(
        `Text(${s(
          `No OpenAI key is set, so nothing was drafted from your message. This is Archway's built-in template "${template}", graded by Archway's real rule engine.`,
        )}, "sm")`,
      ),
    ])}, "soft")`,
  );
}

function summaryCard(p: Program, result: ArchwayResult): string {
  const { score, counts } = result.analysis!;
  const stat = (label: string, key: string, color: string) =>
    p.add(`Box(${list([p.add(`Caption(${s(label)})`), p.add(`Title(${s(counts[key] ?? 0)}, "xl", ${s(color)})`)])}, "col", 0)`);
  const verdict = result.verdict?.pass
    ? p.add(`Badge("Verdict: pass", "success", "shield-check")`)
    : p.add(`Badge("Verdict: blocked", "danger", "shield-alert")`);
  const scoreBlock = p.add(`Col(${list([p.add(`Caption("Health score")`), p.add(`Title(${s(score)}, "3xl")`)])}, 0)`);
  const parts = [
    p.add(`Row(${list([scoreBlock, p.add("Spacer()"), verdict])}, 2, "start")`),
    p.add(
      `Grid(${list([
        stat("High", "high", "danger"),
        stat("Medium", "medium", "warning"),
        stat("Low", "low", "info"),
        stat("Passed", "pass", "success"),
      ])}, 4, null, 2)`,
    ),
  ];
  const reasons = result.verdict?.reasons ?? [];
  if (reasons.length) parts.push(p.add(`List(${list(reasons.map(s))})`));
  return p.add(`Card(${list(parts)}, "soft")`);
}

function findingCard(p: Program, f: ArchwayFinding): string {
  const sev = SEVERITY[f.severity] ?? { label: String(f.severity), color: "neutral" };
  const parts = [
    p.add(`Row(${list([p.add(`Badge(${s(sev.label)}, ${s(sev.color)})`), p.add(`Title(${s(f.title)}, "md")`)])}, 2, "center", null, true)`),
    p.add(`Text(${s(f.description)}, "sm")`),
  ];
  if (f.recommendation) {
    parts.push(p.add(`Col(${list([p.add(`Label("Recommended fix")`), p.add(`Text(${s(f.recommendation)}, "sm")`)])}, 1)`));
  }
  const names = f.nodeNames ?? [];
  if (names.length) parts.push(p.add(`Row(${list(names.map((n) => p.add(`Badge(${s(n)})`)))}, 1, null, null, true)`));
  return p.add(`Card(${list(parts)})`);
}

function systemsCard(p: Program, result: ArchwayResult): string | null {
  const nodes = (result.archway?.nodes ?? []) as { name?: unknown; layer?: unknown }[];
  if (!nodes.length) return null;
  const byLayer = new Map<string, string[]>();
  for (const n of nodes) {
    const layer = String(n.layer ?? "other");
    if (!byLayer.has(layer)) byLayer.set(layer, []);
    byLayer.get(layer)!.push(String(n.name ?? ""));
  }
  const rows = [...byLayer].map(([layer, names]) => `[${s(layerLabel(layer))}, ${s(names.join(", "))}]`);
  const edges = result.archway?.edges?.length ?? 0;
  return p.add(
    `Card(${list([
      p.add(`Title("What Archway drew", "md")`),
      p.add(`Caption(${s(`${plural(nodes.length, "system", "systems")}, ${plural(edges, "connection", "connections")}`)})`),
      p.add(`Table(["Layer", "Systems"], [${rows.join(", ")}])`),
    ])})`,
  );
}

function notesCard(p: Program, result: ArchwayResult): string | null {
  const groups: [string, string[] | undefined][] = [
    ["Conflicts with the request", result.conflicts],
    ["Questions for you", result.needs_clarification],
    ["Assumptions", result.assumptions],
    ["Run notes", result.notes],
  ];
  const parts: string[] = [];
  for (const [label, items] of groups) {
    if (!items?.length) continue;
    parts.push(p.add(`Col(${list([p.add(`Label(${s(label)})`), p.add(`List(${list(items.map(s))})`)])}, 1)`));
  }
  return parts.length ? p.add(`Card(${list(parts)})`) : null;
}

/** OpenUI Lang for one Archway outcome. The root is always `Col`. */
export function buildAnswer(outcome: ArchwayOutcome, opts: AnswerOptions = {}): string {
  const p = new Program();

  if (outcome.kind === "failure") {
    return p.print(
      notGraded(p, "Archway could not grade this", "Not graded", [outcome.message], "Nothing was scored: Archway's rule engine did not run."),
    );
  }

  const result = outcome.result;
  if (!result.ok || !result.analysis) {
    const errors = result.errors?.length ? result.errors : ["Archway returned a result with no analysis."];
    const children = notGraded(
      p,
      result.name || "Draft architecture",
      "Draft failed validation",
      errors,
      "Nothing was scored: the rule engine only grades a valid draft.",
    );
    const notes = notesCard(p, result);
    return p.print(notes ? [...children, notes] : children);
  }

  const children: string[] = [];
  if (opts.preview) children.push(previewBanner(p, result));

  const rounds = result.analysisCalls ? ` · ${plural(result.analysisCalls, "analysis round", "analysis rounds")}` : "";
  children.push(
    p.add(
      `Col(${list([
        p.add(`Title(${s(result.name || "Draft architecture")}, "lg")`),
        p.add(`Caption(${s(`${result.industry || "No industry set"} · graded by Archway's rule engine${rounds}`)})`),
      ])}, 1)`,
    ),
  );
  children.push(summaryCard(p, result));

  const findings = result.analysis.findings ?? [];
  const problems = PROBLEM_ORDER.flatMap((sev) => findings.filter((f) => f.severity === sev));
  const passed = findings.filter((f) => f.severity === "pass");
  const other = findings.filter((f) => f.severity !== "pass" && !PROBLEM_ORDER.includes(f.severity));

  if (problems.length || other.length) {
    children.push(p.add(`Title("Findings to fix", "md")`));
    for (const f of [...problems, ...other]) children.push(findingCard(p, f));
    if (!opts.preview && opts.request && problems.length) {
      const ask = `${opts.request} Fix this finding: ${problems[0].title}.`;
      children.push(p.add(`Button("Ask Archway to fix the top finding", @ToAssistant(${s(ask)}), "outline")`));
    }
  } else {
    children.push(p.add(`Card(${list([p.add(`Badge("No findings to fix", "success", "circle-check")`)])})`));
  }

  if (passed.length) {
    const items = passed.map((f) => p.add(`ListItem(${s(f.title)}, ${s(f.description)})`));
    children.push(p.add(`Card(${list([p.add(`Title("Checks passed", "md")`), p.add(`List(${list(items)})`)])})`));
  }

  const systems = systemsCard(p, result);
  if (systems) children.push(systems);
  const notes = notesCard(p, result);
  if (notes) children.push(notes);

  return p.print(children);
}
