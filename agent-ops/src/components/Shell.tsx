import React from "react";
import { NavLink } from "react-router-dom";
import { Activity, AlertTriangle, BarChart3, Bell, Bot, LayoutDashboard, Moon, Plug, RefreshCw, Settings, Sun } from "lucide-react";
import { useStore } from "../lib/store";
import { ago } from "../lib/format";

export default function Shell({ children }: { children: React.ReactNode }) {
  const s = useStore();
  const openIncidents = s.incidents.filter((i) => i.status !== "resolved").length;
  const running = s.executions.filter((e) => e.status === "RUNNING").length;
  const needsAuth = s.apps.filter((a) => a.reauthRequired).length;
  const isLive = s.settings.mode === "live" && !!s.settings.sessionToken;
  return (
    <div id="shell">
      <header id="topnav">
        <a className="brand" href="archway.html" title="Back to the Archway canvas"><span className="mark">A</span>Archway <small>· Agent Ops</small></a>
        <span className={`chip ${isLive ? "good" : "info"} dot`} title={isLive ? `Reading from ${s.settings.baseUrl}` : "Deterministic demo data — set a Cobalt session token in Settings to go live"}>{isLive ? "LIVE · Cobalt" : "DEMO DATA"}</span>
        <span className="chip neutral">{s.settings.environment}</span>
        <span className="spacer" />
        {isLive && <span className="hint">synced {ago(s.lastSync)}</span>}
        <button className="btn sm" onClick={() => void s.refresh()} disabled={!isLive || s.loading} title="Re-fetch apps, workflows and executions from Cobalt"><RefreshCw size={13} className={s.loading ? "spin" : ""} /> Sync</button>
        <button className="btn sm" onClick={() => s.setSettings({ theme: s.settings.theme === "dark" ? "light" : "dark" })} title="Toggle light / dark theme">{s.settings.theme === "dark" ? <Sun size={13} /> : <Moon size={13} />} {s.settings.theme === "dark" ? "Light" : "Dark"}</button>
        <a className="btn sm hide-sm" href="archway.html" title="Open the architecture canvas">⇆ Canvas</a>
      </header>
      <nav id="mobnav" aria-label="Pages">
        <NavLink to="/" end className={({ isActive }) => (isActive ? "on" : "")}>Overview</NavLink>
        <NavLink to="/agents" className={({ isActive }) => (isActive ? "on" : "")}>Agents</NavLink>
        <NavLink to="/integrations" className={({ isActive }) => (isActive ? "on" : "")}>Integrations{needsAuth > 0 && <i className="dot hot" />}</NavLink>
        <NavLink to="/observability" className={({ isActive }) => (isActive ? "on" : "")}>Executions</NavLink>
        <NavLink to="/errors" className={({ isActive }) => (isActive ? "on" : "")}>Errors{openIncidents > 0 && <i className="dot hot" />}</NavLink>
        <NavLink to="/notifications" className={({ isActive }) => (isActive ? "on" : "")}>Notifications</NavLink>
        <NavLink to="/analytics" className={({ isActive }) => (isActive ? "on" : "")}>Analytics</NavLink>
        <NavLink to="/settings" className={({ isActive }) => (isActive ? "on" : "")}>Settings</NavLink>
      </nav>
      <nav id="rail">
        <div className="sect">Operate</div>
        <NavLink to="/" end className={({ isActive }) => (isActive ? "on" : "")}><LayoutDashboard size={15} /> Overview</NavLink>
        <NavLink to="/agents" className={({ isActive }) => (isActive ? "on" : "")}><Bot size={15} /> Agents <span className="n">{s.agents.length}</span></NavLink>
        <NavLink to="/integrations" className={({ isActive }) => (isActive ? "on" : "")}><Plug size={15} /> Integrations {needsAuth > 0 && <span className="n hot">{needsAuth} re-auth</span>}</NavLink>
        <div className="sect">Observe</div>
        <NavLink to="/observability" className={({ isActive }) => (isActive ? "on" : "")}><Activity size={15} /> Executions {running > 0 && <span className="n">{running} live</span>}</NavLink>
        <NavLink to="/errors" className={({ isActive }) => (isActive ? "on" : "")}><AlertTriangle size={15} /> Errors {openIncidents > 0 && <span className="n hot">{openIncidents}</span>}</NavLink>
        <NavLink to="/notifications" className={({ isActive }) => (isActive ? "on" : "")}><Bell size={15} /> Notifications</NavLink>
        <div className="sect">Report</div>
        <NavLink to="/analytics" className={({ isActive }) => (isActive ? "on" : "")}><BarChart3 size={15} /> Analytics & Reports</NavLink>
        <div className="sect">Configure</div>
        <NavLink to="/settings" className={({ isActive }) => (isActive ? "on" : "")}><Settings size={15} /> Settings</NavLink>
        <div style={{ marginTop: "auto", padding: "14px 10px 4px" }} className="hint">Agents, channels and rules are stored in this browser. Executions, apps and workflows come from Cobalt in live mode.</div>
      </nav>
      <main id="content">{children}</main>
      <div className="toasts">{s.toasts.map((t) => <div key={t.id} className={`toast ${t.tone ?? ""}`}>{t.msg}</div>)}</div>
    </div>
  );
}
