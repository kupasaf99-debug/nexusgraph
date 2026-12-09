import { BadRequestError, errorResponse, getClient, readJson } from "@/lib/agents/client";
import { parseKb, type KbClaim } from "@/lib/agents/knowledge-base";
import { runSynthesis } from "@/lib/agents/synthesis-engine";

export const runtime = "nodejs";
export const maxDuration = 180;

export async function POST(req: Request) {
  try {
    const body = await readJson<{ kb?: unknown; newSource?: { id?: unknown; title?: unknown; claims?: unknown } }>(req);
    const kb = parseKb(body.kb);
    const ns = body.newSource;
    if (!ns || typeof ns.id !== "string") throw new BadRequestError("newSource.id is required.");
    const claims = parseKb([{ id: ns.id, title: String(ns.title ?? ""), kind: "x", claims: ns.claims }])[0]?.claims ?? [];
    const client = getClient(req);
    return Response.json(await runSynthesis(client, kb, { id: ns.id, title: String(ns.title ?? "Untitled"), claims: claims as KbClaim[] }));
  } catch (err) {
    return errorResponse(err);
  }
}
