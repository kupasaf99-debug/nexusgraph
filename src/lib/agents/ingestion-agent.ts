/**
 * Stage 2 — Multi-Modal Structured Ingestion Agent.
 *
 * Input: deduplicated keyframes (JPEG data URLs + timestamps) and/or a
 * timestamped transcript, or paginated text for articles/PDFs/URLs.
 * Output: schema-validated atomic claims, visual resources and entities via
 * Claude Structured Outputs (output_config.format = json_schema).
 */
import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { formatTimestamp } from "../format";
import type { SourceKind, TranscriptSegment, UsageSample } from "../types";
import { BadRequestError, createStructured, MODELS } from "./client";
import { INGESTION_SCHEMA, type IngestionOutput, sanitizeIngestion } from "./schemas";

export interface IngestRequest {
  kind: SourceKind;
  title: string;
  frames?: { t: number; dataUrl: string }[];
  transcript?: TranscriptSegment[];
  pages?: string[];
}

const MAX_FRAMES = 20;
const MAX_TEXT_CHARS = 120_000;

const SYSTEM = `You are the ingestion stage of NexusGraph. You turn one source into structured, verifiable knowledge.

Rules:
- atomic_claims: each claim is ONE standalone assertion (a fact, measurement, recommendation, or methodological stance) that a reader could check or dispute without seeing the source. Split compound sentences. Skip filler, greetings and pure navigation. Prefer 6–20 claims for a typical source.
- evidence_quote must be copied verbatim from the transcript, an on-screen slide, or the page text. If the claim comes from a slide, quote the slide text.
- For video, timestamp is the MM:SS of the frame or transcript segment where the claim is made. For paginated text, set page_number.
- visual_resources: every URL, GitHub repository, package, CLI command, or named software tool that appears on screen (browser bars, slides, terminals, code) or is spoken aloud. raw_text is exactly what you read, including likely OCR errors; ocr_corrected_url is your best correction (e.g. "githuh.com/x" -> "https://github.com/x"). Commands have ocr_corrected_url = null unless they contain a URL.
- confidence_score reflects legibility and how certain the reading is (0..1).
- entities: core concepts, technologies, people and organisations central to the source (max 12).`;

function clipText(pages: string[]): string {
  let used = 0;
  const out: string[] = [];
  for (let i = 0; i < pages.length && used < MAX_TEXT_CHARS; i++) {
    const page = pages[i].slice(0, MAX_TEXT_CHARS - used);
    used += page.length;
    out.push(`<page number="${i + 1}">\n${page}\n</page>`);
  }
  return out.join("\n");
}

export function buildIngestionContent(req: IngestRequest): Anthropic.ContentBlockParam[] {
  const content: Anthropic.ContentBlockParam[] = [];
  content.push({ type: "text", text: `Source type: ${req.kind}\nTitle: ${req.title}` });

  const frames = (req.frames ?? []).slice(0, MAX_FRAMES);
  if (frames.length) {
    content.push({
      type: "text",
      text: `The following ${frames.length} keyframes were kept by perceptual deduplication; each marks a real visual transition.`,
    });
    for (const f of frames) {
      const m = f.dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
      if (!m) continue;
      content.push({ type: "text", text: `Keyframe at ${formatTimestamp(f.t)}:` });
      content.push({
        type: "image",
        source: { type: "base64", media_type: m[1] as "image/jpeg" | "image/png" | "image/webp", data: m[2] },
      });
    }
  }
  if (req.transcript?.length) {
    const text = req.transcript.map((s) => `[${formatTimestamp(s.start)}] ${s.text}`).join("\n");
    content.push({ type: "text", text: `<transcript>\n${text.slice(0, MAX_TEXT_CHARS)}\n</transcript>` });
  }
  if (req.pages?.length) content.push({ type: "text", text: `<document>\n${clipText(req.pages)}\n</document>` });

  content.push({ type: "text", text: "Extract the structured knowledge for this source." });
  return content;
}

const KINDS: SourceKind[] = ["video", "article", "pdf", "url"];

/** Validates and trims an untrusted request body. Throws BadRequestError with a user-facing message. */
export function validateIngestRequest(body: unknown): IngestRequest {
  const b = (body ?? {}) as Record<string, unknown>;
  if (!KINDS.includes(b.kind as SourceKind)) throw new BadRequestError("kind must be one of video, article, pdf, url.");
  const title = typeof b.title === "string" && b.title.trim() ? b.title.trim().slice(0, 300) : "Untitled source";
  const frames = Array.isArray(b.frames)
    ? b.frames
        .filter((f): f is { t: number; dataUrl: string } => !!f && typeof f.t === "number" && typeof f.dataUrl === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(f.dataUrl))
        .slice(0, MAX_FRAMES)
    : [];
  const transcript = Array.isArray(b.transcript)
    ? b.transcript.filter((t): t is TranscriptSegment => !!t && typeof t.start === "number" && typeof t.text === "string" && t.text.trim().length > 0)
    : [];
  const pages = Array.isArray(b.pages) ? b.pages.filter((p): p is string => typeof p === "string") : [];
  const textChars = transcript.reduce((a, t) => a + t.text.length, 0) + pages.reduce((a, p) => a + p.trim().length, 0);
  if (!frames.length && textChars < 40) {
    throw new BadRequestError(
      b.kind === "video"
        ? "Nothing to analyse: no keyframes could be extracted and no transcript was provided."
        : "This source has no readable text (empty page, image-only PDF, or blocked content).",
    );
  }
  return { kind: b.kind as SourceKind, title, frames, transcript, pages };
}

export async function runIngestion(
  client: Anthropic,
  req: IngestRequest,
): Promise<{ output: IngestionOutput; usage: UsageSample }> {
  const { value, usage } = await createStructured<unknown>(
    client,
    {
      model: MODELS.ingest,
      max_tokens: 8000,
      system: SYSTEM,
      messages: [{ role: "user", content: buildIngestionContent(req) }],
      output_config: { format: { type: "json_schema", schema: INGESTION_SCHEMA } },
    },
    "ingest",
  );
  return { output: sanitizeIngestion(value), usage };
}
