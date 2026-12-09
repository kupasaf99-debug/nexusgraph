/**
 * JSON Schemas for Claude Structured Outputs (output_config.format).
 * Every object is closed (additionalProperties: false) and lists every key as
 * required; optional values are expressed as nullable unions.
 */

type Schema = Record<string, unknown>;

const str = (description?: string): Schema => ({ type: "string", ...(description ? { description } : {}) });
const nullable = (inner: Schema, description?: string): Schema => ({
  anyOf: [inner, { type: "null" }],
  ...(description ? { description } : {}),
});
const obj = (properties: Record<string, Schema>): Schema => ({
  type: "object",
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const arr = (items: Schema, description?: string): Schema => ({ type: "array", items, ...(description ? { description } : {}) });
const enumOf = (values: string[], description?: string): Schema => ({ type: "string", enum: values, ...(description ? { description } : {}) });

export const INGESTION_SCHEMA = obj({
  summary: str("Two-sentence neutral summary of the source."),
  atomic_claims: arr(
    obj({
      claim: str("One standalone factual or methodological assertion, understandable without context."),
      evidence_quote: str("Verbatim words from the transcript, slide, or page that ground the claim."),
      timestamp: nullable(str(), "MM:SS for video sources, otherwise null."),
      page_number: nullable({ type: "integer" }, "1-based page for paginated text, otherwise null."),
    }),
  ),
  visual_resources: arr(
    obj({
      kind: enumOf(["url", "repo", "command", "tool"]),
      raw_text: str("Exactly as seen on screen or heard, including OCR mistakes."),
      ocr_corrected_url: nullable(str(), "Best-guess corrected absolute URL, or null for commands/tools without a URL."),
      label: str("Short human label, e.g. 'tokio-rs/tokio' or 'cargo add tokio'."),
      confidence_score: { type: "number", description: "0..1 confidence that the reading is correct." },
      origin: enumOf(["visual", "spoken", "text"]),
      timestamp: nullable(str(), "MM:SS for video sources, otherwise null."),
      page_number: nullable({ type: "integer" }),
    }),
  ),
  entities: arr(obj({ name: str(), type: enumOf(["concept", "technology", "person", "organization"]) })),
});

export interface IngestionOutput {
  summary: string;
  atomic_claims: { claim: string; evidence_quote: string; timestamp: string | null; page_number: number | null }[];
  visual_resources: {
    kind: "url" | "repo" | "command" | "tool";
    raw_text: string;
    ocr_corrected_url: string | null;
    label: string;
    confidence_score: number;
    origin: "visual" | "spoken" | "text";
    timestamp: string | null;
    page_number: number | null;
  }[];
  entities: { name: string; type: "concept" | "technology" | "person" | "organization" }[];
}

export const SYNTHESIS_SCHEMA = obj({
  edges: arr(
    obj({
      new_claim_id: str(),
      existing_claim_id: str(),
      relation: enumOf(["SUPPORTS", "CONTRADICTS", "EXTENDS"]),
      rationale: str("One sentence explaining the relation, referencing both claims."),
      conflict_resolution_note: nullable(
        str(),
        "Only for CONTRADICTS: how a reader should reconcile the conflict (conditions, methodology, which evidence is stronger). Null otherwise.",
      ),
      confidence: { type: "number" },
    }),
  ),
});

export interface SynthesisOutput {
  edges: {
    new_claim_id: string;
    existing_claim_id: string;
    relation: "SUPPORTS" | "CONTRADICTS" | "EXTENDS";
    rationale: string;
    conflict_resolution_note: string | null;
    confidence: number;
  }[];
}

export const ROUTER_SCHEMA = obj({
  source_ids: arr(str(), "IDs of the sources most likely to answer the question, most relevant first."),
  needs_contradictions: { type: "boolean", description: "True if the question is about disagreements or trade-offs." },
});

export interface RouterOutput {
  source_ids: string[];
  needs_contradictions: boolean;
}

export const ANSWER_SCHEMA = obj({
  sentences: arr(
    obj({
      text: str("One sentence of the answer, without citation markup."),
      claim_ids: arr(str(), "IDs of the knowledge-base claims that ground this sentence. Never empty."),
    }),
  ),
});

export interface AnswerOutput {
  sentences: { text: string; claim_ids: string[] }[];
}

// ───────────── Defensive normalisation ─────────────
// Structured outputs guarantee the schema in normal operation, but a misconfigured
// model, a proxy, or a future API change must never crash the client. These
// coerce anything unexpected into the documented shape and drop invalid items.

const s = (v: unknown, max = 2000): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const n = (v: unknown, fallback: number): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : [];
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
const clamp01 = (v: unknown) => Math.max(0, Math.min(1, n(v, 0.5)));
const nullableStr = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 2048) : null);
const nullableInt = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);

export function sanitizeIngestion(raw: unknown): IngestionOutput {
  const o = (raw ?? {}) as Record<string, unknown>;
  return {
    summary: s(o.summary, 600),
    atomic_claims: list(o.atomic_claims)
      .map((c) => ({ claim: s(c.claim, 600), evidence_quote: s(c.evidence_quote, 600), timestamp: nullableStr(c.timestamp), page_number: nullableInt(c.page_number) }))
      .filter((c) => c.claim.length > 0)
      .slice(0, 80),
    visual_resources: list(o.visual_resources)
      .map((r) => ({
        kind: oneOf(r.kind, ["url", "repo", "command", "tool"] as const, "url"),
        raw_text: s(r.raw_text, 600),
        ocr_corrected_url: nullableStr(r.ocr_corrected_url),
        label: s(r.label, 200) || s(r.raw_text, 200),
        confidence_score: clamp01(r.confidence_score),
        origin: oneOf(r.origin, ["visual", "spoken", "text"] as const, "visual"),
        timestamp: nullableStr(r.timestamp),
        page_number: nullableInt(r.page_number),
      }))
      .filter((r) => r.raw_text.length > 0)
      .slice(0, 60),
    entities: list(o.entities)
      .map((e) => ({ name: s(e.name, 120), type: oneOf(e.type, ["concept", "technology", "person", "organization"] as const, "concept") }))
      .filter((e) => e.name.length > 0)
      .slice(0, 24),
  };
}

export function sanitizeSynthesis(raw: unknown): SynthesisOutput {
  const o = (raw ?? {}) as Record<string, unknown>;
  return {
    edges: list(o.edges)
      .map((e) => ({
        new_claim_id: s(e.new_claim_id, 100),
        existing_claim_id: s(e.existing_claim_id, 100),
        relation: oneOf(e.relation, ["SUPPORTS", "CONTRADICTS", "EXTENDS"] as const, "EXTENDS"),
        rationale: s(e.rationale, 800),
        conflict_resolution_note: nullableStr(e.conflict_resolution_note),
        confidence: clamp01(e.confidence),
      }))
      .filter((e) => e.new_claim_id.length > 0 && e.existing_claim_id.length > 0),
  };
}

export function sanitizeRouter(raw: unknown): RouterOutput {
  const o = (raw ?? {}) as Record<string, unknown>;
  return {
    source_ids: Array.isArray(o.source_ids) ? o.source_ids.filter((x): x is string => typeof x === "string").slice(0, 20) : [],
    needs_contradictions: o.needs_contradictions === true,
  };
}

export function sanitizeAnswer(raw: unknown): AnswerOutput {
  const o = (raw ?? {}) as Record<string, unknown>;
  return {
    sentences: list(o.sentences)
      .map((x) => ({
        text: s(x.text, 1200),
        claim_ids: Array.isArray(x.claim_ids) ? x.claim_ids.filter((i): i is string => typeof i === "string") : [],
      }))
      .filter((x) => x.text.length > 0)
      .slice(0, 12),
  };
}
