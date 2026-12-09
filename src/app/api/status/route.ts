export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Lets the UI know whether a server-side key exists (never returns the key). */
export function GET() {
  return Response.json({ serverKey: Boolean(process.env.ANTHROPIC_API_KEY) });
}
