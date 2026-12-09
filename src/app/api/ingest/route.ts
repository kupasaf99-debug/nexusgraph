import { errorResponse, getClient, readJson } from "@/lib/agents/client";
import { runIngestion, validateIngestRequest } from "@/lib/agents/ingestion-agent";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const input = validateIngestRequest(await readJson(req));
    const client = getClient(req);
    return Response.json(await runIngestion(client, input));
  } catch (err) {
    return errorResponse(err);
  }
}
