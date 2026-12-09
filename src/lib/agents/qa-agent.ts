/**
 * Stage 5 — Grounded Citation Q&A.
 *
 * 1. Router (Haiku): picks the sources most likely to answer, from a compact
 *    catalogue (titles, summaries). Cheap and fast.
 * 2. Synthesiser (Sonnet): answers with the cached <knowledge_base> prefix
 *    (shared with the synthesis engine) and must attach claim ids to every
 *    sentence. Ids are validated server-side; ungrounded sentences are flagged.
 */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { UsageSample } from "../types";
import { createStructured, MODELS } from "./client";
import type { KbSource } from "./knowledge-base";
import { ANSWER_SCHEMA, ROUTER_SCHEMA, sanitizeAnswer, sanitizeRouter } from "./schemas";
import { cachedSystem } from "./synthesis-engine";

export interface GroundedAnswer {
  sentences: { text: string; claimIds: string[]; grounded: boolean }[];
  routedSourceIds: string[];
  usage: UsageSample[];
}

export async function answerQuestion(
  client: Anthropic,
  kb: KbSource[],
  question: string,
  contradictions: { fromClaimId: string; toClaimId: string; note?: string }[],
): Promise<GroundedAnswer> {
  const catalogue = kb
    .map((s) => `- ${s.id} | ${s.kind} | ${s.title}${s.summary ? ` — ${s.summary}` : ""}`)
    .join("\n");

  if (!kb.length) {
    return {
      sentences: [{ text: "This workspace has no analysed sources yet. Add a source, then ask again.", claimIds: [], grounded: false }],
      routedSourceIds: [],
      usage: [],
    };
  }

  // Routing is an optimisation: if Haiku fails, fall back to "all sources" instead of failing the question.
  let route = { source_ids: [] as string[], needs_contradictions: contradictions.length > 0 };
  const usage: UsageSample[] = [];
  try {
    const r = await createStructured<unknown>(
      client,
      {
        model: MODELS.route,
        max_tokens: 400,
        system: "You route questions to the most relevant sources in a research workspace. Return only ids that appear in the catalogue.",
        messages: [{ role: "user", content: `Catalogue:\n${catalogue}\n\nQuestion: ${question}` }],
        output_config: { format: { type: "json_schema", schema: ROUTER_SCHEMA } },
      },
      "route",
    );
    route = sanitizeRouter(r.value);
    usage.push(r.usage);
  } catch (err) {
    // Auth/permission problems will fail the answer call too: surface them. Anything else: degrade.
    if (err instanceof Anthropic.APIError && (err.status === 401 || err.status === 403)) throw err;
  }
  const known = new Set(kb.map((s) => s.id));
  const routed = route.source_ids.filter((id) => known.has(id));

  const conflictBlock =
    route.needs_contradictions && contradictions.length
      ? `\nKnown contradictions (claim id pairs):\n${contradictions
          .map((c) => `- ${c.fromClaimId} vs ${c.toClaimId}${c.note ? `: ${c.note}` : ""}`)
          .join("\n")}`
      : "";

  const a = await createStructured<unknown>(client, {
    model: MODELS.answer,
    max_tokens: 2000,
    system: cachedSystem(kb),
    messages: [
      {
        role: "user",
        content: `Answer the question using only the knowledge base. Prioritise these sources: ${routed.join(", ") || "any"}.${conflictBlock}

Write 2–6 concise sentences. Every sentence must list the claim ids that support it. If sources disagree, say so and cite both sides. If the knowledge base cannot answer, return one sentence saying so, citing the closest claim.

Question: ${question}`,
      },
    ],
    output_config: { format: { type: "json_schema", schema: ANSWER_SCHEMA } },
  }, "answer");
  usage.push(a.usage);
  const answer = sanitizeAnswer(a.value);

  const claimIds = new Set(kb.flatMap((s) => s.claims.map((c) => c.id)));
  return {
    sentences: answer.sentences.map((s) => {
      const valid = s.claim_ids.filter((id) => claimIds.has(id));
      return { text: s.text, claimIds: valid, grounded: valid.length > 0 };
    }),
    routedSourceIds: routed,
    usage,
  };
}
