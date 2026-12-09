"use client";
import { BaseEdge, type Edge, EdgeLabelRenderer, type EdgeProps, getStraightPath, type InternalNode, useInternalNode } from "@xyflow/react";
import { memo } from "react";
import type { SourceEdge } from "@/lib/graph-model";
import type { RelationType } from "@/lib/types";

export type RelationEdgeData = { edge: SourceEdge; dimmed: boolean; active: boolean; focused: boolean };
export type RelationFlowEdge = Edge<RelationEdgeData, "relation">;

export const EDGE_COLOR: Record<RelationType, string> = {
  SUPPORTS: "var(--supports)",
  CONTRADICTS: "var(--contradicts)",
  EXTENDS: "var(--extends)",
};
const SHORT: Record<RelationType, string> = { SUPPORTS: "SUP", CONTRADICTS: "CON", EXTENDS: "EXT" };

type Pt = { x: number; y: number };

function rect(n: InternalNode) {
  const w = n.measured.width ?? 256;
  const h = n.measured.height ?? 150;
  const { x, y } = n.internals.positionAbsolute;
  return { cx: x + w / 2, cy: y + h / 2, hw: w / 2 + 6, hh: h / 2 + 6 };
}

/** Point where the segment from a's centre towards b's centre leaves a's (padded) box. */
function borderPoint(a: ReturnType<typeof rect>, b: ReturnType<typeof rect>): Pt {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  if (!dx && !dy) return { x: a.cx, y: a.cy };
  const t = Math.min(Math.abs(a.hw / (dx || 1e-9)), Math.abs(a.hh / (dy || 1e-9)));
  return { x: a.cx + dx * t, y: a.cy + dy * t };
}

/** Floating edge: centre-to-centre, clipped at both node borders, with a signal pulse when active. */
function RelationEdgeImpl({ id, source, target, data }: EdgeProps<RelationFlowEdge>) {
  const sn = useInternalNode(source);
  const tn = useInternalNode(target);
  if (!sn || !tn || !data) return null;
  const a = rect(sn);
  const b = rect(tn);
  const s = borderPoint(a, b);
  const t = borderPoint(b, a);
  const [path, lx, ly] = getStraightPath({ sourceX: s.x, sourceY: s.y, targetX: t.x, targetY: t.y });
  const { edge, dimmed, active, focused } = data;
  const color = EDGE_COLOR[edge.dominant];
  const conflict = edge.dominant === "CONTRADICTS";
  const live = active || focused || conflict;

  return (
    <g className={`redge ${dimmed ? "is-dimmed" : ""} ${focused ? "is-focused" : ""} rel-${edge.dominant.toLowerCase()}`}>
      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke: color,
          strokeWidth: focused ? 2.5 : conflict ? 2 : active ? 1.75 : 1.25,
          strokeDasharray: edge.dominant === "EXTENDS" ? "4 4" : undefined,
          opacity: dimmed ? 0.12 : 1,
        }}
        interactionWidth={18}
      />
      {live && !dimmed && <path d={path} className="pulse" style={{ stroke: color }} fill="none" />}
      <EdgeLabelRenderer>
        <div
          className={`edge-label mono ${dimmed ? "is-dimmed" : ""} ${focused ? "is-focused" : ""}`}
          style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
        >
          {(Object.keys(edge.counts) as RelationType[])
            .filter((k) => edge.counts[k] > 0)
            .map((k) => (
              <span key={k} className={`edge-seg rel-${k.toLowerCase()}`}>
                {SHORT[k]}
                <em>{edge.counts[k]}</em>
              </span>
            ))}
        </div>
      </EdgeLabelRenderer>
    </g>
  );
}

export const RelationEdge = memo(RelationEdgeImpl);
