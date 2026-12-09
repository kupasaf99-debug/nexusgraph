import { BadRequestError, errorResponse, readJson } from "@/lib/agents/client";
import { htmlToText, paginate } from "@/lib/agents/html-text";
import { extractMetadata, safeRequest } from "@/lib/agents/link-verifier";
import { correctUrl } from "@/lib/agents/ocr-correct";
import { SsrfError } from "@/lib/agents/ssrf";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Fetches a public web page through the SSRF guard and returns readable, paginated text. */
export async function POST(req: Request) {
  try {
    const { url } = await readJson<{ url?: unknown }>(req);
    const fixed = typeof url === "string" ? correctUrl(url) : null;
    if (!fixed) throw new BadRequestError("Enter a valid public http(s) URL.");
    let res;
    try {
      res = await safeRequest(fixed.url, { method: "GET", maxBytes: 2 * 1024 * 1024 });
    } catch (err) {
      if (err instanceof SsrfError) throw new BadRequestError(`Blocked for safety: ${err.message}.`);
      const msg = err instanceof Error ? err.message : String(err);
      return Response.json({ error: `Could not reach the page (${msg.slice(0, 120)}).`, code: "UNREACHABLE" }, { status: 502 });
    }
    if (res.status >= 400) return Response.json({ error: `The page returned HTTP ${res.status}.`, code: "UNREACHABLE" }, { status: 502 });
    const type = res.headers["content-type"] ?? "";
    if (type.includes("pdf")) throw new BadRequestError("That URL is a PDF. Download it and use the PDF tab instead.");
    if (!type.includes("html") && !type.includes("text")) throw new BadRequestError(`Unsupported content type: ${type || "unknown"}.`);
    const meta = extractMetadata(res.body, res.finalUrl);
    const pages = paginate(type.includes("html") ? htmlToText(res.body) : res.body);
    if (!pages.join("").trim()) throw new BadRequestError("The page has no readable text (it may be rendered client-side).");
    return Response.json({ url: res.finalUrl, title: meta.title ?? new URL(res.finalUrl).hostname, pages });
  } catch (err) {
    return errorResponse(err);
  }
}
