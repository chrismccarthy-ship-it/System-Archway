import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { StoreProvider } from "./lib/store";
import Shell from "./components/Shell";
import Bridge from "./components/Bridge";
import Overview from "./pages/Overview";
import Agents from "./pages/Agents";
import Integrations from "./pages/Integrations";
import Observability from "./pages/Observability";
import Errors from "./pages/Errors";
import Notifications from "./pages/Notifications";
import Analytics from "./pages/Analytics";
import SettingsPage from "./pages/Settings";

export default function App() {
  return (
    <StoreProvider>
      <Bridge />
      <HashRouter>
        <Shell>
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/agents" element={<Agents />} />
            <Route path="/integrations" element={<Integrations />} />
            <Route path="/observability" element={<Observability />} />
            <Route path="/errors" element={<Errors />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Shell>
      </HashRouter>
    </StoreProvider>
  );
}
