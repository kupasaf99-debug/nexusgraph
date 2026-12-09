/**
 * Pure graph model: aggregates claim-level relations into source-level edges
 * and computes a stable force-directed layout. Existing node positions are
 * pinned so adding a source never reshuffles what the user already looked at.
 */
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceCenter, type SimulationNodeDatum } from "d3-force";
import type { Relation, RelationType, Workspace } from "./types";

export interface SourceEdge {
  id: string;
  a: string;
  b: string;
  counts: Record<RelationType, number>;
  dominant: RelationType;
  relationIds: string[];
}

const PRIORITY: RelationType[] = ["CONTRADICTS", "SUPPORTS", "EXTENDS"];

export function aggregateEdges(relations: Relation[]): SourceEdge[] {
  const map = new Map<string, SourceEdge>();
  for (const r of relations) {
    if (r.fromSourceId === r.toSourceId) continue;
    const [a, b] = [r.fromSourceId, r.toSourceId].sort();
    const key = `${a}__${b}`;
    const e = map.get(key) ?? { id: key, a, b, counts: { SUPPORTS: 0, CONTRADICTS: 0, EXTENDS: 0 }, dominant: "EXTENDS" as RelationType, relationIds: [] };
    e.counts[r.type]++;
    e.relationIds.push(r.id);
    map.set(key, e);
  }
  for (const e of map.values()) e.dominant = PRIORITY.find((t) => e.counts[t] > 0)!;
  return [...map.values()];
}

type SimNode = SimulationNodeDatum & { id: string };

/** Node footprint used for overlap checks (card size + gutter). */
export const NODE_BOX = { w: 268 + 64, h: 190 + 56 };

function overlaps(p: { x: number; y: number }, others: { x: number; y: number }[]) {
  return others.some((o) => Math.abs(o.x - p.x) < NODE_BOX.w && Math.abs(o.y - p.y) < NODE_BOX.h);
}

/**
 * Deterministic free-slot placement for a node added to an existing layout:
 * walk outward on rings around the centroid and take the first spot that
 * doesn't overlap any card. Existing nodes never move.
 */
export function placeNew(existing: { x: number; y: number }[], preferNear?: { x: number; y: number }) {
  const c = preferNear ?? {
    x: existing.reduce((a, p) => a + p.x, 0) / Math.max(1, existing.length),
    y: existing.reduce((a, p) => a + p.y, 0) / Math.max(1, existing.length),
  };
  for (let ring = 0; ring < 12; ring++) {
    const r = ring * 140;
    const steps = ring === 0 ? 1 : 8 + ring * 4;
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2 - Math.PI / 2;
      const p = { x: Math.round(c.x + Math.cos(a) * r * 1.35), y: Math.round(c.y + Math.sin(a) * r) };
      if (!overlaps(p, existing)) return p;
    }
  }
  return { x: c.x, y: c.y + existing.length * NODE_BOX.h };
}

export function layout(
  ws: Pick<Workspace, "sources" | "relations">,
  previous: Record<string, { x: number; y: number }> = {},
  size = { width: 1000, height: 700 },
): Record<string, { x: number; y: number }> {
  const ids = ws.sources.map((s) => s.id);
  const n = ids.length;

  // Incremental: keep every known position, slot new nodes into free space.
  const known = ids.filter((id) => previous[id]);
  if (known.length > 0) {
    const out: Record<string, { x: number; y: number }> = {};
    for (const id of known) out[id] = previous[id];
    for (const id of ids.filter((x) => !previous[x])) out[id] = placeNew(Object.values(out));
    return out;
  }

  const nodes: SimNode[] = ids.map((id, i) => {
    const prev = previous[id];
    if (prev) return { id, x: prev.x, y: prev.y, fx: prev.x, fy: prev.y };
    const angle = (i / Math.max(1, n)) * Math.PI * 2;
    return { id, x: size.width / 2 + Math.cos(angle) * 260, y: size.height / 2 + Math.sin(angle) * 200 };
  });
  const edges = aggregateEdges(ws.relations).map((e) => ({ source: e.a, target: e.b, weight: e.relationIds.length }));
  const sim = forceSimulation(nodes)
    .force("charge", forceManyBody().strength(-1400))
    .force("link", forceLink<SimNode, { source: string; target: string; weight: number }>(edges).id((d) => d.id).distance(300).strength(0.35))
    .force("collide", forceCollide(190))
    .force("center", forceCenter(size.width / 2, size.height / 2))
    .stop();
  sim.tick(300);
  // Final pass: nudge any remaining rectangular overlaps into free slots.
  const out: Record<string, { x: number; y: number }> = {};
  for (const d of nodes) {
    const p = { x: Math.round(d.x ?? 0), y: Math.round(d.y ?? 0) };
    out[d.id] = overlaps(p, Object.values(out)) ? placeNew(Object.values(out), p) : p;
  }
  return out;
}
