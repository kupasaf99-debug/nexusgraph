import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { createDemoWorkspace } from "@/data/demo-workspace";
import { runIngestion } from "@/lib/agents/ingestion-agent";
import { toKbSources } from "@/lib/agents/knowledge-base";
import { answerQuestion } from "@/lib/agents/qa-agent";
import { runSynthesis } from "@/lib/agents/synthesis-engine";

type Params = Anthropic.MessageCreateParamsNonStreaming;

function fakeClient(replies: unknown[]) {
  const calls: Params[] = [];
  const client = {
    messages: {
      create: async (p: Params) => {
        calls.push(p);
        const body = replies.shift();
        return {
          stop_reason: "end_turn",
          content: [{ type: "text", text: JSON.stringify(body) }],
          usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 900, cache_creation_input_tokens: 0 },
        };
      },
    },
  } as unknown as Anthropic;
  return { client, calls };
}

const ws = createDemoWorkspace();

describe("ingestion agent", () => {
  it("sends keyframes as images with timestamps and requests a json_schema output", async () => {
    const { client, calls } = fakeClient([{ summary: "s", atomic_claims: [], visual_resources: [], entities: [] }]);
    await runIngestion(client, {
      kind: "video",
      title: "t",
      frames: [{ t: 65, dataUrl: "data:image/jpeg;base64,AAAA" }],
      transcript: [{ start: 65, end: 70, text: "hello" }],
    });
    const p = calls[0];
    expect(p.output_config?.format?.type).toBe("json_schema");
    const content = p.messages[0].content as Anthropic.ContentBlockParam[];
    expect(content.some((b) => b.type === "image")).toBe(true);
    expect(content.some((b) => b.type === "text" && b.text === "Keyframe at 01:05:")).toBe(true);
    expect(content.some((b) => b.type === "text" && b.text.includes("[01:05] hello"))).toBe(true);
  });
});

describe("synthesis engine", () => {
  it("caches the knowledge base, enables extended thinking, and drops edges with unknown ids", async () => {
    const kb = toKbSources(ws, "src_vid_tpc");
    const { client, calls } = fakeClient([
      {
        edges: [
          { new_claim_id: "c_tpc_7", existing_claim_id: "c_paper_4", relation: "SUPPORTS", rationale: "r", conflict_resolution_note: null, confidence: 0.9 },
          { new_claim_id: "c_tpc_7", existing_claim_id: "c_made_up", relation: "CONTRADICTS", rationale: "r", conflict_resolution_note: "n", confidence: 2 },
        ],
      },
    ]);
    const newSource = toKbSources({ sources: ws.sources.filter((s) => s.id === "src_vid_tpc") })[0];
    const { relations, usage } = await runSynthesis(client, kb, newSource);
    const p = calls[0];
    const system = p.system as Anthropic.TextBlockParam[];
    expect(system[1].cache_control).toEqual({ type: "ephemeral" });
    expect(system[1].text).toContain("<knowledge_base>");
    expect(p.thinking).toEqual({ type: "enabled", budget_tokens: 4000 });
    expect(relations).toHaveLength(1);
    expect(relations[0]).toMatchObject({ fromSourceId: "src_vid_tpc", toSourceId: "src_pdf_paper", type: "SUPPORTS" });
    expect(usage.cacheReadTokens).toBe(900);
  });
});

describe("grounded Q&A", () => {
  it("routes with the router model, reuses the cached prefix, and flags ungrounded sentences", async () => {
    const kb = toKbSources(ws);
    const { client, calls } = fakeClient([
      { source_ids: ["src_art_bench", "nope"], needs_contradictions: true },
      { sentences: [{ text: "a", claim_ids: ["c_bench_3"] }, { text: "b", claim_ids: ["invented"] }] },
    ]);
    const out = await answerQuestion(client, kb, "q?", [{ fromClaimId: "c_bench_3", toClaimId: "c_echo_8" }]);
    expect(calls[0].model).toMatch(/haiku/);
    expect(calls[1].model).toMatch(/sonnet/);
    expect((calls[1].system as Anthropic.TextBlockParam[])[1].cache_control).toEqual({ type: "ephemeral" });
    expect(JSON.stringify(calls[1].messages)).toContain("c_bench_3 vs c_echo_8");
    expect(out.routedSourceIds).toEqual(["src_art_bench"]);
    expect(out.sentences.map((s) => s.grounded)).toEqual([true, false]);
  });
});
