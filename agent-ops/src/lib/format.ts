export const fmtNum = (n: number) => n.toLocaleString("en-US");
export const fmtPct = (n: number, d = 1) => `${n.toFixed(d)}%`;
export const fmtMs = (ms?: number) => {
  if (ms == null) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${(ms / 60_000).toFixed(1)} min`;
};
export const fmtTime = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
export const fmtDate = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "—");
export const ago = (iso?: string) => {
  if (!iso) return "—";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${Math.round(s)}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
};
export const uid = (p = "id") => `${p}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
export const pct = (a: number, b: number) => (b === 0 ? 0 : (a / b) * 100);
export const quantile = (arr: number[], q: number) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  return s[base + 1] !== undefined ? s[base] + rest * (s[base + 1] - s[base]) : s[base];
};
export const statusTone = (s: string): "good" | "bad" | "warn" | "info" | "neutral" => {
  if (s === "COMPLETED" || s === "Success" || s === "sent" || s === "resolved" || s === "active") return "good";
  if (s === "ERRORED" || s === "TIMED_OUT" || s === "Errored" || s === "Timed_Out" || s === "failed" || s === "Rejected") return "bad";
  if (s === "RUNNING" || s === "STOPPING" || s === "Waiting" || s === "Ready" || s === "open" || s === "queued") return "warn";
  if (s === "acknowledged" || s === "simulated" || s === "draft") return "info";
  return "neutral";
};
export const appColor = (slug: string) => {
  const palette = ["#34D3B7", "#56C1F5", "#A78BFA", "#6EA8FE", "#F2B84B", "#F0796B", "#F16DA9", "#7DD87D"];
  let h = 0;
  for (const c of slug) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
};
export const initials = (name: string) => name.split(/[\s-]+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
export const sevRank: Record<string, number> = { low: 0, medium: 1, high: 2, critical: 3 };
