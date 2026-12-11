import { useState } from "react";
import { useStore, DEFAULT_SETTINGS } from "../lib/store";
import { Card, Field, Toggle } from "../components/ui";
import { createClient } from "../lib/cobaltClient";

export default function SettingsPage() {
  const s = useStore();
  const [token, setToken] = useState(s.settings.sessionToken);
  const [baseUrl, setBaseUrl] = useState(s.settings.baseUrl);
  const [org, setOrg] = useState(s.settings.orgName);
  const [test, setTest] = useState<string>();

  const testConn = async () => {
    setTest("Testing…");
    try { const apps = await createClient({ ...s.settings, sessionToken: token, baseUrl }).getApps(); setTest(`OK — ${apps.length} enabled application(s) visible to this session token.`); }
    catch (e) { setTest(`Failed: ${e instanceof Error ? e.message : String(e)}`); }
  };
  const goLive = () => { s.setSettings({ sessionToken: token.trim(), baseUrl: baseUrl.trim() || DEFAULT_SETTINGS.baseUrl, mode: token.trim() ? "live" : "demo", orgName: org }); s.toast(token.trim() ? "Live mode on — syncing from Cobalt" : "Demo mode", "ok"); };

  return (
    <>
      <div className="page-h"><div><h1>Settings</h1><p>Connect the console to Cobalt (Refold), choose the environment, and control whether alerts really leave the browser.</p></div></div>
      <div className="grid g2">
        <Card title="Cobalt connection" sub="frontend SDK · @cobaltio/cobalt-js">
          <div className="form">
            <Field label="Session token" hint="Generate a linked-account session token with the Cobalt backend SDK (server side), then paste it here. It is stored only in this browser's localStorage."><input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="eyJhbGciOi…" autoComplete="off" /></Field>
            <Field label="API base URL" hint="Only change this for a self-hosted or on-prem Cobalt deployment."><input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} /></Field>
            <Field label="Organisation display name"><input value={org} onChange={(e) => setOrg(e.target.value)} /></Field>
            <div className="actions"><button className="btn" onClick={() => void testConn()} disabled={!token}>Test connection</button><button className="btn primary" onClick={goLive}>{token ? "Save & go live" : "Save (demo mode)"}</button>{s.settings.sessionToken && <button className="btn danger" onClick={() => { setToken(""); s.setSettings({ sessionToken: "", mode: "demo" }); }}>Disconnect</button>}</div>
            {test && <div className={`banner ${test.startsWith("OK") ? "ok" : ""}`} style={{ marginBottom: 0 }}>{test}</div>}
          </div>
        </Card>
        <div className="grid" style={{ alignContent: "start" }}>
          <Card title="Environment & behaviour">
            <div className="form">
              <Field label="Environment" hint="Filters executions by Cobalt environment."><select value={s.settings.environment} onChange={(e) => s.setSettings({ environment: e.target.value as "test" | "production" })}><option value="production">production</option><option value="test">test</option></select></Field>
              <Toggle on={s.settings.liveSends} onChange={(v) => s.setSettings({ liveSends: v })} label={<span><b>Live notification sends</b> — when off, every alert is logged as <i>simulated</i> and nothing leaves the browser.</span>} />
              <Toggle on={s.settings.theme === "light"} onChange={(v) => s.setSettings({ theme: v ? "light" : "dark" })} label="Light theme" />
              <Field label="Delivery log retention (days)"><input type="number" min={1} max={365} value={s.settings.retentionDays} onChange={(e) => s.setSettings({ retentionDays: Number(e.target.value) || 30 })} /></Field>
            </div>
          </Card>
          <Card title="How this fits Archway">
            <p className="hint" style={{ margin: 0 }}>Archway's canvas describes <i>how</i> systems should connect. Agent Ops is the run-time view: the agents and Cobalt integrations that implement those connections, with traces, errors, alerting and reporting. Export a report here and attach it to the architecture JSON from the canvas for a before/after review.</p>
            <div className="actions" style={{ marginTop: 10 }}><a className="btn" href="archway.html">⇆ Open the canvas</a><button className="btn danger sm" onClick={() => { Object.keys(localStorage).filter((k) => k.startsWith("archway.agentops.")).forEach((k) => localStorage.removeItem(k)); location.reload(); }}>Reset local data</button></div>
          </Card>
        </div>
      </div>
    </>
  );
}
