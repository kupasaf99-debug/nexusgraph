"use client";
import { useEffect, useRef, useState } from "react";
import { compactNumber } from "@/lib/format";
import { exportJson, exportObsidian } from "@/lib/export";
import { useStore } from "@/lib/store";
import { summarize } from "@/lib/telemetry";
import { Icon } from "../ui/Icon";

export function Header() {
  const ws = useStore((s) => s.workspace);
  const telemetry = useStore((s) => s.telemetry);
  const hasKey = useStore((s) => s.hasKey);
  const jobs = useStore((s) => s.jobs);
  const activeJobs = Object.values(jobs);
  const openModal = useStore((s) => s.openModal);
  const loadDemo = useStore((s) => s.loadDemo);
  const [exportOpen, setExportOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const t = summarize(telemetry);

  useEffect(() => {
    if (!exportOpen) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setExportOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [exportOpen]);

  return (
    <header className="header">
      <div className="header-left">
        <span className="logo-mark" aria-hidden />
        <span className="wordmark">NexusGraph</span>
        <span className="header-sep" />
        <span className="ws-title">{ws.title}</span>
        {ws.demo && <span className="tag">Demo · synthetic sources</span>}
      </div>
      <div className="header-right">
        <span className={`agent-state mono ${activeJobs.length ? "is-busy" : ""}`} title={hasKey ? "Claude connected" : "Demo mode: add a key to ingest"}>
          <span className={`led ${activeJobs.length ? "led-busy" : hasKey ? "led-ok" : "led-idle"}`} />
          {activeJobs.length ? `AGENT · ${activeJobs[0].stage}` : hasKey ? "CLAUDE · READY" : "DEMO MODE"}
        </span>
        <button className="pill mono" onClick={() => openModal("telemetry")} title="Token usage, cache savings, frame deduplication">
          <span className="pill-metric">
            <b>{compactNumber(t.total)}</b> tok
          </span>
          <span className="pill-sep" />
          <span className="pill-metric">
            <b>{compactNumber(t.framesSkipped)}</b> frames saved
          </span>
          <span className="pill-sep" />
          <span className="pill-metric" title="Prompt cache hit rate">
            <span className="cachebar">
              <span style={{ width: `${Math.round(t.cacheHitRate * 100)}%` }} />
            </span>
            {Math.round(t.cacheHitRate * 100)}%
          </span>
        </button>
        <button className="btn ghost" onClick={loadDemo}>
          Load Demo Workspace
        </button>
        <div className="menu-anchor" ref={menuRef}>
          <button className="btn ghost" onClick={() => setExportOpen((v) => !v)} aria-expanded={exportOpen}>
            <Icon name="download" size={14} /> Export Graph <Icon name="chevronDown" size={12} />
          </button>
          {exportOpen && (
            <div className="menu" role="menu">
              <button role="menuitem" onClick={() => (exportObsidian(ws), setExportOpen(false))}>
                Obsidian vault <span className="mono muted">.zip · .md</span>
              </button>
              <button role="menuitem" onClick={() => (exportJson(ws), setExportOpen(false))}>
                Graph data <span className="mono muted">.json</span>
              </button>
            </div>
          )}
        </div>
        <button className={`btn ghost ${hasKey ? "" : "attention"}`} onClick={() => openModal("key")}>
          <Icon name="key" size={14} /> {hasKey ? "API Key" : "Add API Key"}
        </button>
        <button className="btn primary" onClick={() => openModal("add")}>
          <Icon name="plus" size={14} /> Add Source
        </button>
      </div>
    </header>
  );
}
