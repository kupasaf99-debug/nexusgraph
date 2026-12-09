/**
 * Route-level failure modes: every bad input or missing key must produce a
 * structured JSON error with an actionable message, never an unhandled 500.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as ask } from "@/app/api/ask/route";
import { POST as fetchUrl } from "@/app/api/fetch-url/route";
import { POST as ingest } from "@/app/api/ingest/route";
import { GET as status } from "@/app/api/status/route";
import { POST as synthesize } from "@/app/api/synthesize/route";
import { POST as verify } from "@/app/api/verify/route";

const req = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/x", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

async function json(res: Response) {
  return { status: res.status, body: (await res.json()) as { error?: string; code?: string; serverKey?: boolean } };
}

let savedKey: string | undefined;
beforeEach(() => {
  savedKey = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
});
afterEach(() => {
  if (savedKey !== undefined) process.env.ANTHROPIC_API_KEY = savedKey;
});

describe("API routes", () => {
  it("status reports whether a server key exists without leaking it", async () => {
    const r = await json(status());
    expect(r.body).toEqual({ serverKey: false });
  });

  it("ingest without a key → 401 NO_API_KEY with guidance", async () => {
    const r = await json(await ingest(req({ kind: "article", title: "t", pages: ["x".repeat(200)] })));
    expect(r.status).toBe(401);
    expect(r.body.code).toBe("NO_API_KEY");
    expect(r.body.error).toMatch(/API Key dialog/);
  });

  it("malformed JSON → 400, not 500", async () => {
    for (const handler of [ingest, synthesize, ask, verify, fetchUrl]) {
      const r = await json(await handler(req("{not json")));
      expect(r.status).toBe(400);
      expect(r.body.code).toBe("BAD_REQUEST");
    }
  });

  it("ingest rejects unknown kinds and empty content before calling Claude", async () => {
    expect((await json(await ingest(req({ kind: "podcast", title: "t" })))).status).toBe(400);
    const empty = await json(await ingest(req({ kind: "video", title: "t", frames: [], transcript: [] })));
    expect(empty.status).toBe(400);
    expect(empty.body.error).toMatch(/no keyframes/);
  });

  it("ingest rejects a malformed API key format", async () => {
    const r = await json(await ingest(req({ kind: "article", title: "t", pages: ["x".repeat(200)] }, { "x-anthropic-key": "nope" })));
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/format/);
  });

  it("ask validates the question", async () => {
    expect((await json(await ask(req({ question: "   " })))).status).toBe(400);
    expect((await json(await ask(req({ question: "x".repeat(1001) })))).status).toBe(400);
  });

  it("synthesize requires newSource", async () => {
    expect((await json(await synthesize(req({ kb: [] })))).status).toBe(400);
  });

  it("verify requires urls and blocks internal targets without network access", async () => {
    expect((await json(await verify(req({ urls: [] })))).status).toBe(400);
    const r = (await (await verify(req({ urls: ["http://169.254.169.254/latest/meta-data"] }))).json()) as {
      results: Record<string, { status: string }>;
    };
    expect(r.results["http://169.254.169.254/latest/meta-data"].status).toBe("INVALID");
  });

  it("fetch-url refuses SSRF targets with a 400 explanation", async () => {
    for (const url of ["http://127.0.0.1/admin", "http://[::1]/", "http://2130706433/", "file:///etc/passwd", "not a url"]) {
      const r = await json(await fetchUrl(req({ url })));
      expect(r.status).toBe(400);
      expect(r.body.error).toBeTruthy();
    }
  });
});
