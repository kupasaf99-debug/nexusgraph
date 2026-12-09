"use client";
import { useEffect } from "react";
import { getApiKey } from "@/lib/api";
import { useStore } from "@/lib/store";
import { CommandBar } from "./command/CommandBar";
import { GraphCanvas } from "./graph/GraphCanvas";
import { Header } from "./header/Header";
import { InspectorDrawer } from "./inspector/InspectorDrawer";
import { AddSourceModal } from "./modals/AddSourceModal";
import { ApiKeyModal } from "./modals/ApiKeyModal";
import { TelemetryModal } from "./modals/TelemetryModal";
import { ErrorBoundary } from "./ui/ErrorBoundary";

export default function App() {
  const modal = useStore((s) => s.modal);
  const drawerOpen = useStore((s) => !!s.selectedSourceId);

  useEffect(() => {
    const local = !!getApiKey();
    useStore.getState().setHasKey(local);
    if (!local) {
      fetch("/api/status")
        .then((r) => r.json())
        .then((d: { serverKey?: boolean }) => d.serverKey && useStore.getState().setHasKey(true))
        .catch(() => undefined);
    }
  }, []);

  return (
    <div className="app">
      <Header />
      <main className={`main ${drawerOpen ? "drawer-open" : ""}`}>
        <section className="stage">
          <ErrorBoundary label="Graph">
            <GraphCanvas />
          </ErrorBoundary>
          <CommandBar />
        </section>
        <InspectorDrawer />
      </main>
      {modal === "add" && <AddSourceModal />}
      {modal === "key" && <ApiKeyModal />}
      {modal === "telemetry" && <TelemetryModal />}
    </div>
  );
}
