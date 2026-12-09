import { BadRequestError, errorResponse, getClient, readJson } from "@/lib/agents/client";
import { parseKb } from "@/lib/agents/knowledge-base";
import { answerQuestion } from "@/lib/agents/qa-agent";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const body = await readJson<{ question?: unknown; kb?: unknown; contradictions?: unknown }>(req);
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question || question.length > 1000) throw new BadRequestError("Question must be 1–1000 characters.");
    const kb = parseKb(body.kb);
    const contradictions = Array.isArray(body.contradictions)
      ? body.contradictions
          .filter((c): c is { fromClaimId: string; toClaimId: string; note?: string } => !!c && typeof c.fromClaimId === "string" && typeof c.toClaimId === "string")
          .slice(0, 50)
      : [];
    const client = getClient(req);
    return Response.json(await answerQuestion(client, kb, question, contradictions));
  } catch (err) {
    return errorResponse(err);
  }
}
