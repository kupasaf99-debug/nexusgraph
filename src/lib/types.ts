/**
 * Domain model for a NexusGraph workspace.
 *
 * A workspace is a set of Sources (videos, articles, PDFs, URLs). Each Source
 * carries atomic claims, visual/spoken resources and entities produced by the
 * ingestion agent. Relations connect individual claims across sources and are
 * aggregated into source-level graph edges for display.
 */

export type SourceKind = "video" | "article" | "pdf" | "url";

export type RelationType = "SUPPORTS" | "CONTRADICTS" | "EXTENDS";

export type LinkStatus = "LIVE" | "REDIRECTED" | "UNREACHABLE" | "PENDING" | "INVALID";

export type ResourceKind = "url" | "repo" | "command" | "tool";

export interface Anchor {
  /** Seconds from start of a video. */
  seconds?: number;
  /** 1-based page number for PDFs / paginated text. */
  page?: number;
}

export interface AtomicClaim {
  id: string;
  sourceId: string;
  text: string;
  evidenceQuote: string;
  anchor: Anchor;
}

export interface LinkMetadata {
  status: LinkStatus;
  httpStatus?: number;
  finalUrl?: string;
  title?: string;
  description?: string;
  image?: string;
  checkedAt?: string;
  error?: string;
  /** Domain-level typo fix applied by the deterministic verifier. */
  typoFix?: { from: string; to: string };
}

export interface VisualResource {
  id: string;
  sourceId: string;
  kind: ResourceKind;
  /** Exactly what was read off the screen / heard. */
  raw: string;
  /** Model-corrected URL (null for commands / tools without a URL). */
  ocrCorrectedUrl: string | null;
  label: string;
  confidence: number;
  origin: "visual" | "spoken" | "text";
  anchor: Anchor;
  link?: LinkMetadata;
}

export interface Entity {
  id: string;
  name: string;
  type: "concept" | "technology" | "person" | "organization";
  sourceIds: string[];
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface FrameStats {
  sampled: number;
  kept: number;
  skipped: number;
  hashBits: number;
  threshold: number;
}

export interface Source {
  id: string;
  kind: SourceKind;
  title: string;
  author?: string;
  origin?: string; // URL or filename
  addedAt: string;
  durationSec?: number;
  /** Playable media URL (object URL for local uploads, /demo/*.mp4 for demo). */
  mediaUrl?: string;
  /** Paginated text for PDFs / articles (used by the reader). */
  pages?: string[];
  transcript?: TranscriptSegment[];
  summary?: string;
  claims: AtomicClaim[];
  resources: VisualResource[];
  frameStats?: FrameStats;
  status: "ready" | "processing" | "error";
  error?: string;
  /** Non-fatal problem (e.g. synthesis failed after claims were extracted). */
  warning?: string;
  synthetic?: boolean;
}

export interface Relation {
  id: string;
  type: RelationType;
  fromClaimId: string;
  toClaimId: string;
  fromSourceId: string;
  toSourceId: string;
  rationale: string;
  conflictResolutionNote?: string;
  confidence: number;
}

export interface Workspace {
  id: string;
  title: string;
  sources: Source[];
  relations: Relation[];
  entities: Entity[];
  demo?: boolean;
}

export interface UsageSample {
  at: string;
  stage: "ingest" | "synthesize" | "route" | "answer";
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface Telemetry {
  samples: UsageSample[];
  framesSampled: number;
  framesKept: number;
}

/** Citation reference embedded in answers: [[cite:<claimId>]] */
export interface Citation {
  claimId?: string;
  resourceId?: string;
  sourceId: string;
  label: string;
  anchor: Anchor;
}

export interface Answer {
  question: string;
  /** Sentences, each with the citations that ground it. */
  sentences: { text: string; citations: Citation[]; grounded: boolean }[];
  mode: "claude" | "offline";
  routedSourceIds: string[];
  /** Shown above the answer, e.g. why Claude wasn't used. */
  notice?: string;
  trace?: { stage: string; model: string; detail: string }[];
}
