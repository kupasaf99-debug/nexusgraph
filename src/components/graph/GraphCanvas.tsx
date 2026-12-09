"use client";
import {
  Background,
  BackgroundVariant,
  type NodeChangeset,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { aggregateEdges, layout } from "@/lib/graph-model";
import { type GraphFilter, useStore } from "@/lib/store";
import type { Source } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { type RelationFlowEdge, RelationEdge } from "./RelationEdge";
import { type SourceFlowNode, SourceNode } from "./SourceNode";

const nodeTypes = { source: SourceNode };
/** Keep fitted nodes clear of the floating toolbar (top) and command bar (bottom). */
const FIT = { padding: { top: "88px", bottom: "112px", left: "48px", right: "48px" }, maxZoom: 1.1 } as const;
const edgeTypes = { relation: RelationEdge };

const FILTERS: { id: GraphFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "videos", label: "Videos" },
  { id: "contradictions", label: "Contradictions Only" },
  { id: "verified", label: "Verified Links" },
];

function verifiedCount(s: Source) {
  return s.resources.filter((r) => r.link?.status === "LIVE" || r.link?.status === "REDIRECTED").length;
}

function Canvas() {
  const ws = useStore((s) => s.workspace);
  const jobs = useStore((s) => s.jobs);
  const filter = useStore((s) => s.filter);
  const setFilter = useStore((s) => s.setFilter);
  const selectedId = useStore((s) => s.selectedSourceId);
  const highlightedClaimId = useStore((s) => s.highlightedClaimId);
  const select = useStore((s) => s.select);
  const setTab = useStore((s) => s.setTab);
  const flow = useReactFlow();

  const positions = useRef<Record<string, { x: number; y: number }>>({});
  const [nodes, setNodes] = useState<SourceFlowNode[]>([]);

  const conflictSources = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of ws.relations.filter((x) => x.type === "CONTRADICTS")) {
      m.set(r.fromSourceId, (m.get(r.fromSourceId) ?? 0) + 1);
      m.set(r.toSourceId, (m.get(r.toSourceId) ?? 0) + 1);
    }
    return m;
  }, [ws.relations]);

  // Claim-level focus: relations touching the highlighted claim, and the sources on the other side.
  const focus = useMemo(() => {
    const rels = highlightedClaimId ? ws.relations.filter((r) => r.fromClaimId === highlightedClaimId || r.toClaimId === highlightedClaimId) : [];
    return {
      relationIds: new Set(rels.map((r) => r.id)),
      sourceIds: new Set(rels.flatMap((r) => [r.fromSourceId, r.toSourceId]).filter((id) => id !== selectedId)),
    };
  }, [ws.relations, highlightedClaimId, selectedId]);

  const conflictClaims = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const r of ws.relations.filter((x) => x.type === "CONTRADICTS")) {
      m.set(r.fromSourceId, [...(m.get(r.fromSourceId) ?? []), r.fromClaimId]);
      m.set(r.toSourceId, [...(m.get(r.toSourceId) ?? []), r.toClaimId]);
    }
    return m;
  }, [ws.relations]);

  const isDimmed = useCallback(
    (s: Source) => {
      if (filter === "videos") return s.kind !== "video";
      if (filter === "contradictions") return !conflictSources.has(s.id);
      if (filter === "verified") return verifiedCount(s) === 0;
      return false;
    },
    [filter, conflictSources],
  );

  const idKey = ws.sources.map((s) => s.id).join("|");
  const relKey = ws.relations.length;

  // Layout only when the set of sources or relations changes; keep user drags.
  useEffect(() => {
    const known = Object.fromEntries(Object.entries(positions.current).filter(([id]) => ws.sources.some((s) => s.id === id)));
    positions.current = layout(ws, known);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idKey, relKey]);

  useEffect(() => {
    setNodes(
      ws.sources.map((s, index) => ({
        id: s.id,
        type: "source",
        position: positions.current[s.id] ?? { x: 0, y: 0 },
        origin: [0.5, 0.5],
        data: {
          source: s,
          index,
          verified: verifiedCount(s),
          conflicts: conflictSources.get(s.id) ?? 0,
          conflictClaimIds: conflictClaims.get(s.id) ?? [],
          dimmed: isDimmed(s),
          selected: s.id === selectedId,
          related: focus.sourceIds.has(s.id),
          job: jobs[s.id],
        },
      })),
    );
  }, [ws.sources, jobs, selectedId, isDimmed, conflictSources, conflictClaims, focus, idKey, relKey]);

  // Re-fit when the source set changes, and after the drawer finishes sliding.
  const drawerOpen = selectedId !== null;
  useEffect(() => {
    const t = setTimeout(() => flow.fitView({ ...FIT, duration: 400 }), drawerOpen ? 320 : 60);
    return () => clearTimeout(t);
  }, [idKey, relKey, drawerOpen, flow]);

  const edges: RelationFlowEdge[] = useMemo(
    () =>
      aggregateEdges(ws.relations).map((e) => {
        const dimmed =
          (filter === "contradictions" && e.dominant !== "CONTRADICTS") ||
          ws.sources.filter((s) => s.id === e.a || s.id === e.b).some(isDimmed);
        return {
          id: e.id,
          source: e.a,
          target: e.b,
          type: "relation",
          data: {
            edge: e,
            dimmed: dimmed || (focus.relationIds.size > 0 && !e.relationIds.some((id) => focus.relationIds.has(id))),
            active: e.a === selectedId || e.b === selectedId,
            focused: e.relationIds.some((id) => focus.relationIds.has(id)),
          },
          zIndex: e.dominant === "CONTRADICTS" ? 2 : 1,
        };
      }),
    [ws.relations, ws.sources, filter, isDimmed, selectedId, focus],
  );

  // React Flow 13 hands us a Changeset; it applies itself and is iterable.
  const onNodesChange = useCallback((changes: NodeChangeset<SourceFlowNode>) => {
    for (const c of changes.getByType("position")) if (c.position) positions.current[c.id] = c.position;
    setNodes((nds) => changes.applyTo(nds));
  }, []);

  const contradictions = ws.relations.filter((r) => r.type === "CONTRADICTS").length;

  return (
    <div className="canvas">
      <div className="canvas-toolbar">
        <div className="toolbar-left">
        <div className="filters" role="tablist" aria-label="Graph filter">
          {FILTERS.map((f) => (
            <button key={f.id} role="tab" aria-selected={filter === f.id} className={`filter ${filter === f.id ? "is-active" : ""}`} onClick={() => setFilter(f.id)}>
              {f.label}
              {f.id === "contradictions" && contradictions > 0 && <span className="count mono">{contradictions}</span>}
            </button>
          ))}
        </div>
        {highlightedClaimId && focus.relationIds.size > 0 && (
          <button className="focus-chip mono" onClick={() => useStore.setState({ highlightedClaimId: null })}>
            <span className="led led-accent" /> CLAIM FOCUS · {focus.relationIds.size} relation{focus.relationIds.size > 1 ? "s" : ""} <Icon name="close" size={10} />
          </button>
        )}
        </div>
        <div className="legend mono">
          <span><i className="lg lg-supports" />Supports</span>
          <span><i className="lg lg-contradicts" />Contradicts</span>
          <span><i className="lg lg-extends" />Extends</span>
        </div>
      </div>

      {ws.sources.length === 0 ? (
        <div className="empty">
          <span className="eyebrow">Empty workspace</span>
          <p>Add a video, PDF or URL — or load the demo workspace to explore a pre-analysed graph.</p>
          <div className="row">
            <button className="btn primary" onClick={() => useStore.getState().openModal("add")}>
              <Icon name="plus" size={14} /> Add Source
            </button>
            <button className="btn" onClick={() => useStore.getState().loadDemo()}>
              Load Demo Workspace
            </button>
          </div>
        </div>
      ) : (
        <ReactFlow<SourceFlowNode, RelationFlowEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onNodeClick={(_, n) => select(n.id)}
          onEdgeClick={(_, e) => {
            select(selectedId === e.target ? e.target : e.source);
            setTab("edges");
          }}
          onPaneClick={() => select(null)}
          nodesConnectable={false}
          minZoom={0.3}
          maxZoom={1.8}
          proOptions={{ hideAttribution: true }}
          fitView
          fitViewOptions={FIT}
        >
          <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--grid-dot)" />
        </ReactFlow>
      )}

      <div className="zoom-controls">
        <button className="icon-btn" aria-label="Zoom in" onClick={() => flow.zoomIn({ duration: 200 })}>
          <Icon name="zoomIn" size={14} />
        </button>
        <button className="icon-btn" aria-label="Zoom out" onClick={() => flow.zoomOut({ duration: 200 })}>
          <Icon name="zoomOut" size={14} />
        </button>
        <button className="icon-btn" aria-label="Fit graph" onClick={() => flow.fitView({ ...FIT, duration: 300 })}>
          <Icon name="fit" size={14} />
        </button>
      </div>
    </div>
  );
}

export function GraphCanvas() {
  return (
    <ReactFlowProvider>
      <Canvas />
    </ReactFlowProvider>
  );
}
