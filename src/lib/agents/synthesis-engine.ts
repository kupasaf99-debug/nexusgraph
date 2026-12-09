/**
 * Stage 4 — Cross-Source Contradiction & Synthesis Engine.
 *
 * The existing workspace is rendered into a deterministic <knowledge_base> block
 * placed in the system prompt with cache_control: { type: "ephemeral" }. Adding
 * a source only appends the new claims in the user turn, so repeated synthesis
 * (and Q&A, which shares the same prefix) reads the knowledge base from cache.
 * Extended thinking is enabled so the model can reason about methodology before
 * committing to SUPPORTS / CONTRADICTS / EXTENDS.
 */
import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { Relation, UsageSample } from "../types";
import { createStructured, MODELS } from "./client";
import { escapeXml, KB_PREAMBLE, type KbClaim, type KbSource, renderKnowledgeBase } from "./knowledge-base";
import { sanitizeSynthesis, SYNTHESIS_SCHEMA } from "./schemas";

export function cachedSystem(kb: KbSource[]): Anthropic.TextBlockParam[] {
  return [
    { type: "text", text: KB_PREAMBLE },
    { type: "text", text: renderKnowledgeBase(kb), cache_control: { type: "ephemeral" } },
  ];
}

const TASK = `Task: compare each NEW claim against the knowledge base and emit only meaningful edges.

Relation definitions:
- SUPPORTS: the existing claim corroborates the new claim with independent evidence (different source, consistent conclusion).
- CONTRADICTS: a direct factual or methodological conflict — both cannot be fully true under the same conditions. Include conflict_resolution_note explaining under which conditions each holds, or which evidence is stronger and why.
- EXTENDS: the new claim builds on, specialises, or adds implementation detail to the existing claim.

Be conservative: no edge is better than a weak edge. Never relate claims from the same source. Use the exact ids.`;

export async function runSynthesis(
  client: Anthropic,
  kb: KbSource[],
  newSource: { id: string; title: string; claims: KbClaim[] },
): Promise<{ relations: Omit<Relation, "id">[]; usage: UsageSample }> {
  if (kb.length === 0 || newSource.claims.length === 0) {
    return {
      relations: [],
      usage: { at: new Date().toISOString(), stage: "synthesize", model: MODELS.synthesize, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
    };
  }
  const newBlock = [
    `<new_source id="${escapeXml(newSource.id)}" title="${escapeXml(newSource.title)}">`,
    ...newSource.claims.map((c) => `<claim id="${escapeXml(c.id)}" at="${escapeXml(c.at)}">${escapeXml(c.text)}</claim>`),
    "</new_source>",
  ].join("\n");

  const { value, usage } = await createStructured<unknown>(client, {
    model: MODELS.synthesize,
    max_tokens: 12000,
    thinking:
      process.env.NEXUS_THINKING_MODE === "adaptive"
        ? { type: "adaptive" }
        : { type: "enabled", budget_tokens: Number(process.env.NEXUS_THINKING_BUDGET ?? 4000) },
    system: cachedSystem(kb),
    messages: [{ role: "user", content: `${TASK}\n\n${newBlock}` }],
    output_config: { format: { type: "json_schema", schema: SYNTHESIS_SCHEMA } },
  }, "synthesize");

  const out = sanitizeSynthesis(value);
  const claimSource = new Map<string, string>();
  for (const s of kb) for (const c of s.claims) claimSource.set(c.id, s.id);
  const newIds = new Set(newSource.claims.map((c) => c.id));

  // Deterministic post-validation: drop edges that reference unknown ids, and duplicates.
  const seen = new Set<string>();
  const relations = out.edges
    .filter((e) => newIds.has(e.new_claim_id) && claimSource.has(e.existing_claim_id))
    .filter((e) => {
      const k = `${e.new_claim_id}|${e.existing_claim_id}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((e) => ({
      type: e.relation,
      fromClaimId: e.new_claim_id,
      toClaimId: e.existing_claim_id,
      fromSourceId: newSource.id,
      toSourceId: claimSource.get(e.existing_claim_id)!,
      rationale: e.rationale,
      conflictResolutionNote: e.relation === "CONTRADICTS" ? e.conflict_resolution_note ?? undefined : undefined,
      confidence: Math.max(0, Math.min(1, e.confidence)),
    }));

  return { relations, usage };
}
