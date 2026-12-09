import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { UsageSample } from "../types";

export const MODELS = {
  ingest: process.env.NEXUS_MODEL_INGEST || "claude-sonnet-4-6",
  synthesize: process.env.NEXUS_MODEL_SYNTHESIZE || "claude-sonnet-4-6",
  route: process.env.NEXUS_MODEL_ROUTER || "claude-haiku-4-5",
  answer: process.env.NEXUS_MODEL_ANSWER || "claude-sonnet-4-6",
} as const;

export class MissingKeyError extends Error {
  code = "NO_API_KEY" as const;
  constructor() {
    super("No Anthropic API key. Add one in the API Key dialog or set ANTHROPIC_API_KEY on the server.");
  }
}

export class BadRequestError extends Error {
  code = "BAD_REQUEST" as const;
}

/** The model answered, but not with JSON matching the schema (refusal, truncation, garbage). */
export class MalformedOutputError extends Error {
  code = "MALFORMED_OUTPUT" as const;
}

/**
 * The key comes from the user's browser (x-anthropic-key header, stored in
 * localStorage) or from the server env for self-hosted deployments. It is never
 * logged or persisted server-side.
 */
export function getClient(req: Request): Anthropic {
  const headerKey = req.headers.get("x-anthropic-key")?.trim();
  const apiKey = headerKey || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new MissingKeyError();
  if (!/^[\x21-\x7e]{20,300}$/.test(apiKey)) throw new BadRequestError("The API key format looks wrong (expected something like sk-ant-…).");
  return new Anthropic({ apiKey, maxRetries: 2, timeout: 120_000 });
}

/** Parses a JSON request body, turning malformed input into a 400 instead of a 500. */
export async function readJson<T>(req: Request, maxBytes = 12 * 1024 * 1024): Promise<T> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new BadRequestError(`Request body too large (${Math.round(len / 1048576)} MB).`);
  const text = await req.text();
  if (text.length > maxBytes) throw new BadRequestError("Request body too large.");
  try {
    const value = JSON.parse(text) as unknown;
    if (!value || typeof value !== "object") throw new Error();
    return value as T;
  } catch {
    throw new BadRequestError("Request body must be a JSON object.");
  }
}

export function usageSample(stage: UsageSample["stage"], model: string, msg: Anthropic.Message): UsageSample {
  const u = msg.usage;
  return {
    at: new Date().toISOString(),
    stage,
    model,
    inputTokens: u?.input_tokens ?? 0,
    outputTokens: u?.output_tokens ?? 0,
    cacheReadTokens: u?.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u?.cache_creation_input_tokens ?? 0,
  };
}

export function addUsage(a: UsageSample, b: UsageSample): UsageSample {
  return {
    ...b,
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
  };
}

/** Structured outputs return the JSON document in the first text block. */
export function parseStructured<T>(msg: Anthropic.Message): T {
  if (msg.stop_reason === "refusal") throw new MalformedOutputError("Claude declined to process this source.");
  if (msg.stop_reason === "max_tokens") throw new MalformedOutputError("Claude's output was cut off before the JSON was complete.");
  const block = msg.content?.find((b): b is Anthropic.TextBlock => b.type === "text");
  if (!block) throw new MalformedOutputError("Claude returned no structured output.");
  const raw = block.text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== "object") throw new Error();
    return value as T;
  } catch {
    throw new MalformedOutputError("Claude's structured output was not valid JSON.");
  }
}

/**
 * messages.create + parseStructured with one automatic retry on malformed output.
 * Usage from both attempts is summed so telemetry stays honest.
 */
export async function createStructured<T>(
  client: Anthropic,
  params: Anthropic.MessageCreateParamsNonStreaming,
  stage: UsageSample["stage"],
): Promise<{ value: T; usage: UsageSample }> {
  let usage: UsageSample | null = null;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const msg = await client.messages.create(params);
    const sample = usageSample(stage, params.model, msg);
    usage = usage ? addUsage(usage, sample) : sample;
    try {
      return { value: parseStructured<T>(msg), usage };
    } catch (err) {
      lastError = err;
      if (msg.stop_reason === "refusal") break; // retrying a refusal won't help
    }
  }
  throw lastError;
}

export function errorResponse(err: unknown): Response {
  if (err instanceof MissingKeyError) return Response.json({ error: err.message, code: err.code }, { status: 401 });
  if (err instanceof BadRequestError) return Response.json({ error: err.message, code: err.code }, { status: 400 });
  if (err instanceof MalformedOutputError) return Response.json({ error: err.message, code: err.code }, { status: 502 });
  if (err instanceof Anthropic.APIError) {
    const status = err.status ?? 502;
    const map: Record<number, [string, string]> = {
      401: ["INVALID_API_KEY", "Anthropic rejected the API key. Check it in the API Key dialog."],
      403: ["FORBIDDEN", "This API key is not allowed to use the configured model."],
      404: ["MODEL_NOT_FOUND", "The configured model is not available for this key. Check NEXUS_MODEL_* settings."],
      413: ["TOO_LARGE", "This source is too large for one request. Try a shorter video or fewer pages."],
      429: ["RATE_LIMITED", "Rate limited by Anthropic. Wait a moment and retry."],
      529: ["OVERLOADED", "Anthropic is overloaded right now. Retry in a minute."],
    };
    const [code, message] = map[status] ?? ["UPSTREAM_ERROR", `Anthropic API error (${status}).`];
    return Response.json({ error: message, code, detail: err.message.slice(0, 300) }, { status: status === 401 ? 401 : status === 429 ? 429 : 502 });
  }
  console.error("[NexusGraph] unhandled route error", err);
  return Response.json({ error: "Unexpected server error. Check the server logs.", code: "INTERNAL" }, { status: 500 });
}
