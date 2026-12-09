"use client";

/**
 * Client-side orchestrator for the pipeline:
 *   1. local dedup (video) / text extraction (PDF, URL)       — in the modal
 *   2. /api/ingest      — structured multi-modal extraction   (fatal on failure)
 *   3. /api/verify      — deterministic link verification     (best effort)
 *   4. /api/synthesize  — cross-source relations, cached KB   (non-fatal: keeps claims)
 * The server stays stateless; the workspace lives in the browser.
 */
import { toKbSources } from "./agents/knowledge-base";
import type { IngestionOutput } from "./agents/schemas";
import { ApiError, KEY_ERRORS, post } from "./api";
import { parseTimestamp, uid } from "./format";
import { useStore } from "./store";
import type { Anchor, AtomicClaim, Entity, FrameStats, LinkMetadata, Relation, Source, SourceKind, TranscriptSegment, UsageSample, VisualResource } from "./types";

export interface PreparedSource {
  kind: SourceKind;
  title: string;
  origin?: string;
  mediaUrl?: string;
  durationSec?: number;
  frames?: { t: number; dataUrl: string }[];
  frameStats?: FrameStats;
  transcript?: TranscriptSegment[];
  pages?: string[];
}

function anchorFrom(kind: SourceKind, timestamp: string | null, page: number | null, limits: { duration?: number; pages?: number }): Anchor {
  if (kind === "video") {
    const t = parseTimestamp(timestamp) ?? 0;
    return { seconds: limits.duration ? Math.min(t, Math.max(0, limits.duration - 0.5)) : t };
  }
  const p = page && page > 0 ? page : 1;
  return { page: limits.pages ? Math.min(p, limits.pages) : p };
}

const looksLikeUrl = (s: string) => /^https?:\/\//i.test(s) || /^[a-z0-9-]+(\.[a-z0-9-]+)+\//i.test(s.trim());

/** Pure mapping from the model's output to domain objects (unit-tested). */
export function mapIngestion(sourceId: string, kind: SourceKind, out: IngestionOutput, limits: { duration?: number; pages?: number } = {}) {
  const claims: AtomicClaim[] = out.atomic_claims.map((c) => ({
    id: uid("c"),
    sourceId,
    text: c.claim,
    evidenceQuote: c.evidence_quote,
    anchor: anchorFrom(kind, c.timestamp, c.page_number, limits),
  }));
  const seen = new Set<string>();
  const resources: VisualResource[] = [];
  for (const r of out.visual_resources) {
    const key = (r.ocr_corrected_url ?? r.label ?? r.raw_text).toLowerCase().replace(/\/+$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    const verifiable = !!r.ocr_corrected_url || looksLikeUrl(r.raw_text);
    resources.push({
      id: uid("r"),
      sourceId,
      kind: r.kind,
      raw: r.raw_text,
      ocrCorrectedUrl: r.ocr_corrected_url,
      label: r.label,
      confidence: r.confidence_score,
      origin: r.origin,
      anchor: anchorFrom(kind, r.timestamp, r.page_number, limits),
      link: verifiable ? { status: "PENDING" } : undefined,
    });
  }
  const entities: Entity[] = out.entities.map((e) => ({ id: uid("e"), name: e.name, type: e.type, sourceIds: [sourceId] }));
  const pos = (a: Anchor) => a.seconds ?? a.page ?? 0;
  claims.sort((a, b) => pos(a.anchor) - pos(b.anchor));
  resources.sort((a, b) => pos(a.anchor) - pos(b.anchor));
  return { claims, resources, entities };
}

export async function verifyResources(sourceId: string, resources: VisualResource[]) {
  const targets = resources.filter((r) => r.link);
  if (!targets.length) return;
  const urls = targets.map((r) => r.ocrCorrectedUrl ?? r.raw);
  const { results } = await post<{ results: Record<string, LinkMetadata & { url: string }> }>("/api/verify", { urls }, { timeoutMs: 90_000 });
  for (const r of targets) {
    const res = results[r.ocrCorrectedUrl ?? r.raw];
    if (!res) continue;
    const { url, ...meta } = res;
    useStore.getState().updateLink(sourceId, r.id, meta, url);
  }
}

function friendly(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export async function ingestPrepared(prep: PreparedSource): Promise<string> {
  const store = useStore.getState();
  const id = uid("src");
  const base: Source = {
    id,
    kind: prep.kind,
    title: prep.title.trim() || "Untitled source",
    origin: prep.origin,
    addedAt: new Date().toISOString(),
    durationSec: prep.durationSec,
    mediaUrl: prep.mediaUrl,
    pages: prep.pages,
    transcript: prep.transcript,
    frameStats: prep.frameStats,
    claims: [],
    resources: [],
    status: "processing",
  };
  store.upsertSource(base);
  store.select(id);
  if (prep.frameStats) store.recordFrames(prep.frameStats.sampled, prep.frameStats.kept);

  let mapped: ReturnType<typeof mapIngestion>;
  try {
    store.setJob(id, { step: 1, stage: prep.frames?.length ? `Reading ${prep.frames.length} keyframes` : "Extracting claims", progress: 0.3 });
    const ingest = await post<{ output: IngestionOutput; usage: UsageSample }>("/api/ingest", {
      kind: prep.kind,
      title: base.title,
      frames: prep.frames,
      transcript: prep.transcript,
      pages: prep.pages,
    });
    store.recordUsage([ingest.usage]);
    mapped = mapIngestion(id, prep.kind, ingest.output, { duration: prep.durationSec, pages: prep.pages?.length });
    store.patchSource(id, { claims: mapped.claims, resources: mapped.resources, summary: ingest.output.summary || undefined });
    store.addEntities(mapped.entities);
  } catch (err) {
    store.patchSource(id, { status: "error", error: friendly(err) });
    store.setJob(id, null);
    if (err instanceof ApiError && KEY_ERRORS.has(err.code)) store.openModal("key", err.message);
    throw err;
  }

  const warnings: string[] = [];
  try {
    store.setJob(id, { step: 2, stage: `Verifying ${mapped.resources.filter((r) => r.link).length} links`, progress: 0.6 });
    await verifyResources(id, mapped.resources);
  } catch (err) {
    warnings.push(`Link verification failed: ${friendly(err)}`);
  }

  try {
    const ws = useStore.getState().workspace;
    const kb = toKbSources(ws, id);
    if (kb.length && mapped.claims.length) {
      store.setJob(id, { step: 3, stage: `Comparing against ${kb.length} sources`, progress: 0.8 });
      const kbNew = toKbSources({ sources: [{ ...base, claims: mapped.claims, status: "ready" }] })[0];
      const synth = await post<{ relations: Omit<Relation, "id">[]; usage: UsageSample }>("/api/synthesize", {
        kb,
        newSource: { id, title: base.title, claims: kbNew.claims },
      });
      store.recordUsage([synth.usage]);
      store.addRelations(synth.relations.map((r) => ({ ...r, id: uid("rel") })));
    }
  } catch (err) {
    warnings.push(`Cross-source synthesis failed (claims were kept): ${friendly(err)}`);
  }

  store.patchSource(id, { status: "ready", warning: warnings.join(" ") || undefined });
  store.setJob(id, null);
  return id;
}
