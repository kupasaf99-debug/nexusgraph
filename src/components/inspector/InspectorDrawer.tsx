"use client";
import { useEffect, useState } from "react";
import { KIND_LABEL } from "@/lib/format";
import { type InspectorTab, sourceById, useStore } from "@/lib/store";
import { Stepper } from "../graph/SourceNode";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { Icon } from "../ui/Icon";
import { ClaimsTab } from "./ClaimsTab";
import { EdgesTab } from "./EdgesTab";
import { LinksTab } from "./LinksTab";
import { ReaderPane, VideoPane } from "./MediaPane";

const TABS: { id: InspectorTab; label: string }[] = [
  { id: "claims", label: "Claims & Timeline" },
  { id: "links", label: "Extracted Links" },
  { id: "edges", label: "Conflicts & Edges" },
];

export function InspectorDrawer() {
  const ws = useStore((s) => s.workspace);
  const selectedId = useStore((s) => s.selectedSourceId);
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  const select = useStore((s) => s.select);
  const removeSource = useStore((s) => s.removeSource);
  const job = useStore((s) => (selectedId ? s.jobs[selectedId] : undefined));
  const source = sourceById(ws, selectedId);
  const [time, setTime] = useState(0);

  useEffect(() => setTime(0), [selectedId]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector(".modal") && select(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [select]);

  const count = (t: InspectorTab) =>
    !source ? 0 : t === "claims" ? source.claims.length : t === "links" ? source.resources.length : ws.relations.filter((r) => r.fromSourceId === source.id || r.toSourceId === source.id).length;

  return (
    <aside className={`drawer ${source ? "is-open" : ""}`} aria-hidden={!source}>
      {source && (
        <ErrorBoundary label="Inspector" key={source.id}>
          <div className="drawer-inner">
          <div className="drawer-head">
            <div>
              <span className={`badge kind-${source.kind}`}>{KIND_LABEL[source.kind]}</span>
              {source.synthetic && <span className="tag">synthetic</span>}
              <span className="mono muted small node-id">SRC·{String(ws.sources.findIndex((x) => x.id === source.id) + 1).padStart(2, "0")}</span>
              <h2 className="drawer-title">{source.title}</h2>
              <p className="mono muted small">{[source.author, source.origin].filter(Boolean).join(" · ")}</p>
            </div>
            <div className="row">
              {!source.synthetic && source.status !== "processing" && (
                <button className="icon-btn" aria-label="Remove source" title="Remove source" onClick={() => removeSource(source.id)}>
                  <Icon name="trash" size={14} />
                </button>
              )}
              <button className="icon-btn" aria-label="Close inspector" onClick={() => select(null)}>
                <Icon name="close" size={14} />
              </button>
            </div>
          </div>

          {source.status === "processing" && (
            <div className="job-banner">
              <Stepper job={job} />
            </div>
          )}
          {source.status === "error" && (
            <div className="banner banner-bad">
              <Icon name="warn" size={14} />
              <div>
                <b>Ingestion failed.</b> {source.error}
                <div className="mono small muted">Remove this source and try again, or check the API key and model settings.</div>
              </div>
            </div>
          )}
          {source.warning && (
            <div className="banner banner-warn">
              <Icon name="warn" size={14} />
              <div>{source.warning}</div>
            </div>
          )}

          {source.status !== "processing" && (
            <div className="provenance mono">
              {source.frameStats && (
                <span>
                  <i>dHash</i> {source.frameStats.sampled}→{source.frameStats.kept} frames
                </span>
              )}
              <span>
                <i>claims</i> {source.claims.length}
              </span>
              <span>
                <i>verified</i> {source.resources.filter((r) => r.link?.status === "LIVE" || r.link?.status === "REDIRECTED").length}/
                {source.resources.filter((r) => r.link).length}
              </span>
              <span>
                <i>relations</i> {count("edges")}
              </span>
            </div>
          )}

          {source.kind === "video" ? <VideoPane source={source} onTime={setTime} /> : <ReaderPane source={source} />}

          {source.summary && <p className="summary">{source.summary}</p>}

          <div className="tabs" role="tablist">
            {TABS.map((t, i) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} className={`tab ${tab === t.id ? "is-active" : ""}`} onClick={() => setTab(t.id)}>
                <span className="tab-idx mono">0{i + 1}</span>
                {t.label} <span className="mono tab-count">{count(t.id)}</span>
              </button>
            ))}
          </div>
          <div className="tab-body" key={tab}>
            {tab === "claims" && <ClaimsTab source={source} currentTime={time} />}
            {tab === "links" && <LinksTab source={source} />}
            {tab === "edges" && <EdgesTab source={source} />}
          </div>
          </div>
        </ErrorBoundary>
      )}
    </aside>
  );
}
