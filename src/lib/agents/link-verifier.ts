/**
 * Stage 3 — Deterministic Link & Metadata Verifier (server only).
 *
 * No model call happens here. Each candidate URL is:
 *   1. normalised and OCR-repaired (ocr-correct.ts)
 *   2. checked by static SSRF rules (scheme, port, credentials, literal IPs)
 *   3. requested through an undici Agent whose DNS lookup hook rejects private,
 *      loopback, link-local and metadata addresses at connect time
 *   4. followed manually across at most 5 redirects, each hop re-validated
 *   5. HEAD first, GET fallback (byte-capped) to read <title>/OpenGraph metadata
 */
import "server-only";
import dns from "node:dns";
import type { LookupAddress } from "node:dns";
import { Agent, request } from "undici";
import type { LinkMetadata } from "../types";
import { decodeEntities } from "./html-text";
import { correctUrl } from "./ocr-correct";
import { SsrfError, assertPublicUrl, isBlockedIp } from "./ssrf";

const TIMEOUT_MS = 6000;
const MAX_REDIRECTS = 5;
const MAX_BYTES = 512 * 1024;
const USER_AGENT = "NexusGraphLinkVerifier/0.1 (+https://github.com/kupasaf99-debug/nexusgraph)";

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

function guardedLookup(hostname: string, options: dns.LookupOptions, callback: LookupCb) {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "");
    const list = addresses as LookupAddress[];
    const blocked = list.find((a) => isBlockedIp(a.address));
    if (blocked || list.length === 0) {
      return callback(new SsrfError(`${hostname} resolves to a non-public address`) as NodeJS.ErrnoException, "");
    }
    if (options.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}

const agent = new Agent({
  connect: { lookup: guardedLookup as never, timeout: TIMEOUT_MS },
  headersTimeout: TIMEOUT_MS,
  bodyTimeout: TIMEOUT_MS,
});

export interface SafeResponse {
  status: number;
  finalUrl: string;
  hops: number;
  headers: Record<string, string>;
  body: string;
}

async function readCapped(body: AsyncIterable<Buffer | Uint8Array>, max: number): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body) {
    const c = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
    size += c.byteLength;
    if (size > max) {
      chunks.push(c.subarray(0, c.byteLength - (size - max)));
      break;
    }
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function headerMap(h: Record<string, string | string[] | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) if (v !== undefined) out[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
  return out;
}

/** SSRF-safe HTTP request with manual, re-validated redirects. */
export async function safeRequest(
  input: string,
  opts: { method?: "GET" | "HEAD"; maxBytes?: number; accept?: string } = {},
): Promise<SafeResponse> {
  const method = opts.method ?? "GET";
  let current = assertPublicUrl(input);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await request(current, {
      method,
      dispatcher: agent,
      headers: {
        "user-agent": USER_AGENT,
        accept: opts.accept ?? "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
        ...(method === "GET" ? { range: `bytes=0-${(opts.maxBytes ?? MAX_BYTES) - 1}` } : {}),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const headers = headerMap(res.headers as Record<string, string | string[] | undefined>);
    if (res.statusCode >= 300 && res.statusCode < 400 && headers.location) {
      await res.body.dump();
      current = assertPublicUrl(new URL(headers.location, current).toString());
      continue;
    }
    const body = method === "GET" ? await readCapped(res.body, opts.maxBytes ?? MAX_BYTES) : (await res.body.dump(), "");
    return { status: res.statusCode, finalUrl: current.toString(), hops: hop, headers, body };
  }
  throw new Error(`Too many redirects (>${MAX_REDIRECTS})`);
}

function meta(html: string, key: string): string | undefined {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key}["']`,
    "i",
  );
  const m = html.match(re);
  const v = m?.[1] ?? m?.[2];
  return v ? decodeEntities(v) : undefined;
}

export function extractMetadata(html: string, baseUrl: string) {
  const title = meta(html, "og:title") ?? decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const description = meta(html, "og:description") ?? meta(html, "description");
  const rawImage = meta(html, "og:image");
  let image: string | undefined;
  if (rawImage) {
    try {
      const u = new URL(rawImage, baseUrl);
      if (u.protocol === "https:") image = u.toString();
    } catch {
      /* ignore */
    }
  }
  return { title: title || undefined, description: description?.slice(0, 280), image };
}

export async function verifyLink(rawUrl: string): Promise<{ url: string; meta: LinkMetadata }> {
  const corrected = correctUrl(rawUrl);
  const checkedAt = new Date().toISOString();
  if (!corrected) return { url: rawUrl, meta: { status: "INVALID", error: "Not a public http(s) URL", checkedAt } };
  const { url, fix } = corrected;

  try {
    let res = await safeRequest(url, { method: "HEAD" });
    // Many hosts reject HEAD or omit metadata: fall back to a byte-capped GET.
    if (res.status >= 400 || (res.headers["content-type"] ?? "").includes("text/html")) {
      res = await safeRequest(url, { method: "GET" });
    }
    const ok = res.status >= 200 && res.status < 400;
    const metaData = res.body ? extractMetadata(res.body, res.finalUrl) : {};
    return {
      url,
      meta: {
        status: !ok ? "UNREACHABLE" : res.hops > 0 ? "REDIRECTED" : "LIVE",
        // A 206 is our own byte-range request succeeding: report it as the resource's 200.
        httpStatus: res.status === 206 ? 200 : res.status,
        finalUrl: res.finalUrl,
        ...metaData,
        checkedAt,
        typoFix: fix,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      url,
      meta: {
        status: err instanceof SsrfError ? "INVALID" : "UNREACHABLE",
        error: message.slice(0, 200),
        checkedAt,
        typoFix: fix,
      },
    };
  }
}

/** Verifies a batch with bounded concurrency. */
export async function verifyLinks(urls: string[], concurrency = 6) {
  const unique = [...new Set(urls)].slice(0, 50);
  const results = new Map<string, LinkMetadata & { url: string }>();
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, unique.length) }, async () => {
      while (i < unique.length) {
        const raw = unique[i++];
        const r = await verifyLink(raw);
        results.set(raw, { ...r.meta, url: r.url });
      }
    }),
  );
  return Object.fromEntries(results);
}
