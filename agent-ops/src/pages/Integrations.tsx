import { useMemo, useState } from "react";
import { Provider, Config } from "@cobaltio/react-cobalt-js";
import { Link } from "react-router-dom";
import { useStore } from "../lib/store";
import { AppIcon, Card, Chip, Drawer, Empty } from "../components/ui";
import { ago } from "../lib/format";

export default function Integrations() {
  const s = useStore();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const [open, setOpen] = useState<string | null>(null);
  const isLive = s.settings.mode === "live" && !!s.settings.sessionToken;
  const cats = useMemo(() => ["All", ...Array.from(new Set(s.apps.map((a) => a.category)))], [s.apps]);
  const list = s.apps.filter((a) => (cat === "All" || a.category === cat) && a.name.toLowerCase().includes(q.toLowerCase()));
  const usedBy = (slug: string) => s.agents.filter((a) => a.apps.includes(slug));
  const runs24 = (slug: string) => s.executions.filter((e) => e.app.slug === slug && Date.now() - new Date(e.createdAt).getTime() < 86_400_000);
  const openApp = s.apps.find((a) => a.slug === open);

  return (
    <>
      <div className="page-h">
        <div><h1>Integrations</h1><p>Connected applications and their Cobalt configuration. The connect, field-mapping and workflow-toggle UI is the <code>Config</code> component from react-cobalt-js, rendered against your session token.</p></div>
        <div className="actions"><input placeholder="Search applications…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} /><div className="tchips">{cats.map((c) => <button key={c} className={`tchip ${cat === c ? "on" : ""}`} onClick={() => setCat(c)}>{c}</button>)}</div></div>
      </div>
      {!isLive && <div className="banner info">Demo mode shows a sample catalogue. Add a session token in <Link to="/settings">Settings</Link> and this page renders the live Cobalt Config component for each enabled application.</div>}
      {s.apps.some((a) => a.reauthRequired) && <div className="banner">{s.apps.filter((a) => a.reauthRequired).map((a) => a.name).join(", ")} need re-authentication. Agents that depend on them will fail at the fetch step until reconnected.</div>}
      <div className="grid g4">
        {list.map((app) => { const agents = usedBy(app.slug); const r = runs24(app.slug); const bad = r.filter((e) => e.error).length; return (
          <Card key={app.slug}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", cursor: "pointer" }} onClick={() => setOpen(app.slug)}>
              <AppIcon slug={app.slug} name={app.name} icon={app.icon} size={36} />
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 700, fontFamily: "var(--disp)" }}>{app.name}</div><div className="hint">{app.category}{app.authType ? ` · ${app.authType}` : ""}</div></div>
              {app.reauthRequired ? <Chip tone="bad" dot>re-auth</Chip> : app.connected ? <Chip tone="good" dot>connected</Chip> : <Chip tone="neutral" dot>not connected</Chip>}
            </div>
            <div className="mono" style={{ display: "flex", gap: 14, marginTop: 12, fontSize: 11.5 }}>
              <span><span className="hint">agents </span>{agents.length}</span><span><span className="hint">runs 24h </span>{r.length}</span><span><span className="hint">failed </span><span style={{ color: bad ? "var(--bad)" : "inherit" }}>{bad}</span></span>
            </div>
            <div className="hint" style={{ marginTop: 6 }}>{app.connected ? `Connected ${ago(app.connectedAt)}` : "—"}</div>
            <div className="actions" style={{ marginTop: 10 }}>
              <button className="btn sm primary" onClick={() => setOpen(app.slug)}>{app.connected ? "Configure" : "Connect"}</button>
              {!isLive && app.connected && <button className="btn sm" onClick={() => s.toggleAppDemo(app.slug)}>Disconnect</button>}
            </div>
          </Card>
        ); })}
        {list.length === 0 && <Card><Empty title="No applications match" hint="Clear the search or category filter." /></Card>}
      </div>
      {openApp && (
        <Drawer title={<span style={{ display: "flex", gap: 10, alignItems: "center" }}><AppIcon slug={openApp.slug} name={openApp.name} icon={openApp.icon} size={26} />{openApp.name}</span>} onClose={() => setOpen(null)} width={560}>
          {isLive ? (
            <div className="cobalt-embed">
              <Provider sessionToken={s.settings.sessionToken} baseApi={s.settings.baseUrl}>
                <Config slug={openApp.slug} removeBranding style={{ borderRadius: 10, maxWidth: "100%" }}
                  onConnect={() => { s.toast(`${openApp.name} connected`, "ok"); void s.refresh(); }}
                  onDisconnect={() => { s.toast(`${openApp.name} disconnected`); void s.refresh(); }}
                  onSave={() => s.toast(`${openApp.name} configuration saved`, "ok")} />
              </Provider>
            </div>
          ) : (
            <>
              <div className="banner info">This is where the Cobalt <code>Config</code> component renders: OAuth or key-based connect, dynamic field mapping, and per-workflow enable toggles for <b>{openApp.name}</b>. It needs a session token, so in demo mode the connect action is simulated.</div>
              <dl className="kv"><dt>Slug</dt><dd>{openApp.slug}</dd><dt>Auth</dt><dd>{openApp.authType ?? "—"}</dd><dt>Status</dt><dd>{openApp.reauthRequired ? "re-authentication required" : openApp.connected ? "connected" : "not connected"}</dd><dt>Used by</dt><dd>{usedBy(openApp.slug).map((a) => a.name).join(", ") || "—"}</dd></dl>
              <div className="actions" style={{ marginTop: 16 }}><button className="btn primary" onClick={() => { s.toggleAppDemo(openApp.slug); s.toast(openApp.connected ? `${openApp.name} disconnected` : `${openApp.name} connected (demo)`, "ok"); }}>{openApp.connected ? "Disconnect (demo)" : "Connect (demo)"}</button><Link className="btn" to="/settings">Add session token</Link></div>
              <h3 style={{ marginTop: 20, fontSize: 13 }}>Code</h3>
              <pre className="json">{`import { Provider, Config } from "@cobaltio/react-cobalt-js";

<Provider sessionToken={token} baseApi="${s.settings.baseUrl}">
  <Config slug="${openApp.slug}" removeBranding
    onConnect={refresh} onDisconnect={refresh} onSave={notify} />
</Provider>`}</pre>
            </>
          )}
        </Drawer>
      )}
    </>
  );
}
