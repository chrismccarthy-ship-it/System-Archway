import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { StoreProvider } from "./lib/store";
import Bridge from "./components/Bridge";
import "./styles.css";

// agent-ops.html?bridge=1 renders only the Archway bridge (used inside the canvas's hidden iframe).
const bridgeOnly = new URLSearchParams(location.search).get("bridge") === "1";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {bridgeOnly ? <StoreProvider><Bridge standalone /></StoreProvider> : <App />}
  </React.StrictMode>,
);
