import React from "react";
import { X } from "lucide-react";
import { appColor, initials, statusTone } from "../lib/format";

export const Card: React.FC<{ title?: React.ReactNode; sub?: React.ReactNode; className?: string; children: React.ReactNode; style?: React.CSSProperties }> = ({ title, sub, className = "", children, style }) => (
  <div className={`card ${className}`} style={style}>
    {title && <h3>{title}{sub && <span className="sub">{sub}</span>}</h3>}
    {children}
  </div>
);

export const KPI: React.FC<{ label: string; value: React.ReactNode; delta?: string; tone?: "up" | "down" | "" }> = ({ label, value, delta, tone = "" }) => (
  <div className="card kpi"><div className="k">{label}</div><div className="v">{value}</div>{delta && <div className={`d ${tone}`}>{delta}</div>}</div>
);

export const Chip: React.FC<{ tone?: "good" | "bad" | "warn" | "info" | "ai" | "neutral"; dot?: boolean; children: React.ReactNode; title?: string }> = ({ tone = "neutral", dot, children, title }) => (
  <span className={`chip ${tone} ${dot ? "dot" : ""}`} title={title}>{children}</span>
);

export const StatusChip: React.FC<{ status: string }> = ({ status }) => <Chip tone={statusTone(status)} dot>{status.replace(/_/g, " ")}</Chip>;

export const Sev: React.FC<{ sev: string }> = ({ sev }) => <span className={`sev ${sev}`}>{sev}</span>;

export const AppIcon: React.FC<{ slug: string; name: string; icon?: string; size?: number }> = ({ slug, name, icon, size = 28 }) =>
  icon ? <img src={icon} alt="" width={size} height={size} style={{ borderRadius: 7, flex: "none", objectFit: "contain", background: "#fff" }} />
    : <span className="appicon" style={{ background: appColor(slug), width: size, height: size }}>{initials(name)}</span>;

export const Toggle: React.FC<{ on: boolean; onChange: (v: boolean) => void; label?: React.ReactNode; disabled?: boolean }> = ({ on, onChange, label, disabled }) => (
  <span className={`toggle ${on ? "on" : ""}`} onClick={() => !disabled && onChange(!on)} role="switch" aria-checked={on} style={disabled ? { opacity: 0.5 } : undefined}><i />{label}</span>
);

export const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <div><label className="lbl">{label}</label>{children}{hint && <div className="hint" style={{ marginTop: 4 }}>{hint}</div>}</div>
);

export const Empty: React.FC<{ title: string; hint?: string }> = ({ title, hint }) => <div className="empty"><b>{title}</b>{hint}</div>;

export const JsonView: React.FC<{ data: unknown }> = ({ data }) => <pre className="json">{data === undefined ? "—" : typeof data === "string" ? data : JSON.stringify(data, null, 2)}</pre>;

export const Drawer: React.FC<{ title: React.ReactNode; onClose: () => void; children: React.ReactNode; actions?: React.ReactNode; width?: number }> = ({ title, onClose, children, actions, width }) => (
  <>
    <div className="drawer-bg" onClick={onClose} />
    <div className="drawer" style={width ? { width: `min(${width}px, 96vw)` } : undefined} role="dialog">
      <div className="dh"><h2>{title}</h2>{actions}<button className="btn ghost sm" onClick={onClose} aria-label="Close"><X size={15} /></button></div>
      <div className="db">{children}</div>
    </div>
  </>
);

export const Bar: React.FC<{ pct: number; color?: string }> = ({ pct, color }) => <div className="bar"><i style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color }} /></div>;

export const Legend: React.FC<{ items: { label: string; color: string }[] }> = ({ items }) => (
  <div className="legend">{items.map((i) => <span key={i.label}><i style={{ background: i.color }} />{i.label}</span>)}</div>
);
