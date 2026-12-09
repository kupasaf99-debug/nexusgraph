/**
 * Deterministic OCR repair for URLs read off video frames.
 *
 * Frame OCR routinely confuses visually similar glyphs (b/h, rn/m, l/1, O/0) and
 * drops or doubles letters. The model already proposes an `ocr_corrected_url`,
 * but we never trust that blindly: this module normalises the string, then snaps
 * the registrable domain to a known developer domain when the edit distance is
 * small and the confusion is plausible. Everything here is pure and unit-tested.
 */

export const KNOWN_DOMAINS = [
  "github.com",
  "gitlab.com",
  "bitbucket.org",
  "crates.io",
  "docs.rs",
  "npmjs.com",
  "pypi.org",
  "huggingface.co",
  "arxiv.org",
  "youtube.com",
  "vercel.com",
  "stackoverflow.com",
  "developer.mozilla.org",
  "rust-lang.org",
  "tokio.rs",
  "kernel.dk",
  "anthropic.com",
  "docs.anthropic.com",
  "platform.claude.com",
  "medium.com",
  "dev.to",
  "reddit.com",
  "wikipedia.org",
  "google.com",
  "cloudflare.com",
  "aws.amazon.com",
  "kubernetes.io",
  "docker.com",
  "hub.docker.com",
  "pkg.go.dev",
  "nodejs.org",
  "reactjs.org",
  "react.dev",
  "nextjs.org",
  "expo.dev",
];

/** Glyph pairs OCR confuses; substitutions between them cost less. */
const CONFUSABLE = new Set(["b:h", "h:b", "l:1", "1:l", "i:l", "l:i", "o:0", "0:o", "s:5", "5:s", "u:v", "v:u", "c:e", "e:c", "g:q", "q:g", "n:m", "m:n"]);

/** Weighted Damerau–Levenshtein (optimal string alignment) distance. */
export function ocrDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) d[i][0] = i;
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const ca = a[i - 1];
      const cb = b[j - 1];
      const sub = ca === cb ? 0 : CONFUSABLE.has(`${ca}:${cb}`) ? 0.5 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + sub);
      if (i > 1 && j > 1 && ca === b[j - 2] && a[i - 2] === cb) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** Normalises a raw OCR'd string into something URL-parseable, or null. */
export function normaliseUrlCandidate(raw: string): string | null {
  let s = raw.trim().replace(/[\s\u200b-\u200d\ufeff]+/g, "");
  s = s.replace(/[),.;:'"\]>]+$/, "").replace(/^[<("'[]+/, "");
  s = s.replace(/^hxxps?/i, (m) => m.replace(/xx/i, "tt"));
  s = s.replace(/^(https?)[;.]\/\//i, "$1://").replace(/^(https?):\/(?!\/)/i, "$1://");
  if (!/^https?:\/\//i.test(s)) {
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(s)) return null;
    s = `https://${s}`;
  }
  try {
    const u = new URL(s);
    if (!u.hostname.includes(".")) return null;
    u.hostname = u.hostname.toLowerCase();
    return u.toString();
  } catch {
    return null;
  }
}

export interface DomainFix {
  url: string;
  fix?: { from: string; to: string };
}

/**
 * Snaps the host to a known domain if it is a near-miss.
 * Only hosts not already known are considered; the threshold scales with length.
 */
export function correctUrl(raw: string): DomainFix | null {
  const normalised = normaliseUrlCandidate(raw);
  if (!normalised) return null;
  const u = new URL(normalised);
  const host = u.hostname.replace(/^www\./, "");
  if (KNOWN_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) return { url: u.toString() };

  let best: { domain: string; dist: number } | null = null;
  for (const domain of KNOWN_DOMAINS) {
    const dist = ocrDistance(host, domain);
    if (!best || dist < best.dist) best = { domain, dist };
  }
  const limit = host.length <= 8 ? 1 : 1.5;
  if (best && best.dist > 0 && best.dist <= limit) {
    const from = u.hostname;
    u.hostname = u.hostname.startsWith("www.") ? `www.${best.domain}` : best.domain;
    return { url: u.toString(), fix: { from, to: u.hostname } };
  }
  return { url: u.toString() };
}
