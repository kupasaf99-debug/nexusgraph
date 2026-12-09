import { describe, expect, it } from "vitest";
import { createDemoWorkspace } from "@/data/demo-workspace";
import { renderKnowledgeBase, toKbSources } from "@/lib/agents/knowledge-base";
import { crc32, toObsidian, zip } from "@/lib/export";
import { aggregateEdges, layout } from "@/lib/graph-model";
import { answerOffline } from "@/lib/local-qa";

const ws = createDemoWorkspace();

describe("demo workspace", () => {
  it("has 2 videos, 1 article, 1 PDF and exactly one contradiction", () => {
    expect(ws.sources.filter((s) => s.kind === "video")).toHaveLength(2);
    expect(ws.sources.filter((s) => s.kind === "article")).toHaveLength(1);
    expect(ws.sources.filter((s) => s.kind === "pdf")).toHaveLength(1);
    expect(ws.relations.filter((r) => r.type === "CONTRADICTS")).toHaveLength(1);
  });
  it("every relation references real claims in the stated sources", () => {
    const claims = new Map(ws.sources.flatMap((s) => s.claims.map((c) => [c.id, c.sourceId])));
    for (const r of ws.relations) {
      expect(claims.get(r.fromClaimId)).toBe(r.fromSourceId);
      expect(claims.get(r.toClaimId)).toBe(r.toSourceId);
    }
  });
  it("text evidence quotes appear verbatim on the cited page", () => {
    for (const s of ws.sources.filter((x) => x.pages))
      for (const c of s.claims) expect(s.pages![c.anchor.page! - 1]).toContain(c.evidenceQuote);
  });
});

describe("knowledge base", () => {
  it("is byte-identical regardless of source order (cache-stable)", () => {
    const reversed = { ...ws, sources: [...ws.sources].reverse() };
    expect(renderKnowledgeBase(toKbSources(reversed))).toBe(renderKnowledgeBase(toKbSources(ws)));
  });
  it("can exclude the source being synthesised", () => {
    expect(toKbSources(ws, "src_vid_echo").some((s) => s.id === "src_vid_echo")).toBe(false);
  });
});

describe("graph model", () => {
  it("aggregates claim relations into one edge per source pair, contradiction dominant", () => {
    const edges = aggregateEdges(ws.relations);
    const pair = edges.find((e) => [e.a, e.b].includes("src_vid_echo") && [e.a, e.b].includes("src_art_bench"))!;
    expect(pair.dominant).toBe("CONTRADICTS");
    expect(pair.counts.SUPPORTS).toBe(1);
  });
  it("pins existing node positions", () => {
    const first = layout(ws);
    const pinned = layout(ws, first);
    expect(pinned).toEqual(first);
  });
});

describe("offline Q&A", () => {
  it("cites every grounded sentence and surfaces the contradiction", () => {
    const a = answerOffline(ws, "Is thread-per-core worth it for an echo server p99 latency?");
    expect(a.sentences.length).toBeGreaterThan(1);
    expect(a.sentences.every((s) => s.citations.length > 0)).toBe(true);
    expect(a.sentences.some((s) => s.text.startsWith("These sources disagree"))).toBe(true);
  });
});

describe("export", () => {
  it("crc32 matches the reference value", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });
  it("writes a valid zip with one note per source plus an index", () => {
    const files = toObsidian(ws);
    expect(files).toHaveLength(5);
    expect(files.find((f) => f.name.endsWith("_Index.md"))!.content).toContain("Contradictions (1)");
    const bytes = zip(files);
    expect(new DataView(bytes.buffer).getUint32(0, true)).toBe(0x04034b50);
    expect(new DataView(bytes.buffer).getUint32(bytes.length - 22, true)).toBe(0x06054b50);
  });
});

describe("layout placement", () => {
  it("never overlaps cards in the initial layout or when sources are added", async () => {
    const { NODE_BOX } = await import("@/lib/graph-model");
    const first = layout(ws);
    const extra = { ...ws, sources: [...ws.sources, { ...ws.sources[0], id: "src_new_1" }, { ...ws.sources[0], id: "src_new_2" }] };
    const next = layout(extra, first);
    for (const id of Object.keys(first)) expect(next[id]).toEqual(first[id]);
    const pts = Object.values(next);
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++)
        expect(Math.abs(pts[i].x - pts[j].x) >= NODE_BOX.w - 64 || Math.abs(pts[i].y - pts[j].y) >= NODE_BOX.h - 56).toBe(true);
  });
});
