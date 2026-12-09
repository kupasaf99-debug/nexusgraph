import { BadRequestError, errorResponse, readJson } from "@/lib/agents/client";
import { verifyLinks } from "@/lib/agents/link-verifier";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Deterministic: no API key required. */
export async function POST(req: Request) {
  try {
    const body = await readJson<{ urls?: unknown }>(req);
    const urls = Array.isArray(body.urls) ? body.urls.filter((u): u is string => typeof u === "string" && u.length > 0 && u.length < 2048) : [];
    if (!urls.length) throw new BadRequestError("urls[] must contain at least one URL.");
    return Response.json({ results: await verifyLinks(urls) });
  } catch (err) {
    return errorResponse(err);
  }
}
