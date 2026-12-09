/**
 * Offline grounded Q&A used in Demo Mode (no API key).
 *
 * This is NOT a language model: it is BM25 retrieval over atomic claims plus a
 * template that cites every sentence. It exists so evaluators can exercise the
 * citation → graph → video-seek loop before adding a key, and it says so in the UI.
 */
import { citationLabel } from "./format";
import type { Answer, AtomicClaim, Citation, Source, VisualResource, Workspace } from "./types";

const STOP = new Set(
  "a an the is are was were be been of to in on for and or but with without by at from as it its this that these those what which who whom why how when where do does did should i we you they my our your can could would will just about into than then there their them so if not no yes vs versus".split(
    " ",
  ),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_\s-]/g, " ")
    .split(/[\s-]+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => t.replace(/(ing|ed|es|s)$/, "") || t);
}

interface Doc {
  claim: AtomicClaim;
  source: Source;
  tokens: string[];
}

export function rankClaims(ws: Workspace, question: string, k = 4): { doc: Doc; score: number }[] {
  const docs: Doc[] = ws.sources.flatMap((source) =>
    source.claims.map((claim) => ({ claim, source, tokens: tokenize(`${claim.text} ${source.title}`) })),
  );
  if (!docs.length) return [];
  const q = [...new Set(tokenize(question))];
  const avg = docs.reduce((a, d) => a + d.tokens.length, 0) / docs.length;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d.tokens)) df.set(t, (df.get(t) ?? 0) + 1);
  const k1 = 1.4;
  const b = 0.75;
  return docs
    .map((doc) => {
      let score = 0;
      for (const t of q) {
        const tf = doc.tokens.filter((x) => x === t).length;
        if (!tf) continue;
        const idf = Math.log(1 + (docs.length - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
        score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * doc.tokens.length) / avg)));
      }
      return { doc, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b2) => b2.score - a.score)
    .slice(0, k);
}

function claimCitation(source: Source, claim: AtomicClaim): Citation {
  return { claimId: claim.id, sourceId: source.id, anchor: claim.anchor, label: citationLabel(source, claim.anchor) };
}

function resourceCitation(source: Source, r: VisualResource): Citation {
  return { resourceId: r.id, sourceId: source.id, anchor: r.anchor, label: citationLabel(source, r.anchor) };
}

const LINK_INTENT = /\b(repo|repos|repository|github|clone|link|links|url|urls|install|tool|tools|crate|crates|command)\b/i;

export function answerOffline(ws: Workspace, question: string): Answer {
  const sentences: Answer["sentences"] = [];
  const routed = new Set<string>();

  const linkIntent = LINK_INTENT.test(question);
  if (linkIntent) {
    // Round-robin across sources so one video doesn't monopolise the answer; dedupe by target.
    const perSource = ws.sources.map((s) =>
      s.resources.filter((r) => (r.kind === "repo" || r.kind === "command") && r.link?.status !== "UNREACHABLE").map((r) => ({ s, r })),
    );
    const seen = new Set<string>();
    for (let round = 0; sentences.length < 6 && perSource.some((l) => l.length > round); round++) {
      for (const list of perSource) {
        const item = list[round];
        if (!item || sentences.length >= 6) continue;
        const key = item.r.link?.finalUrl ?? item.r.ocrCorrectedUrl ?? item.r.label;
        if (seen.has(key)) continue;
        seen.add(key);
        routed.add(item.s.id);
        const what = item.r.kind === "command" ? `run \`${item.r.label.replace(/^\$\s*/, "")}\`` : `see ${item.r.ocrCorrectedUrl ?? item.r.raw}`;
        sentences.push({ text: `${item.s.title} shows: ${what}.`, citations: [resourceCitation(item.s, item.r)], grounded: true });
      }
    }
  }

  const all = rankClaims(ws, question, linkIntent ? 2 : 4);
  const ranked = all.filter((r, i) => i < 2 || r.score >= (all[0]?.score ?? 0) * 0.3);
  const used = new Set<string>();
  for (const { doc } of ranked) {
    used.add(doc.claim.id);
    routed.add(doc.source.id);
    sentences.push({ text: doc.claim.text, citations: [claimCitation(doc.source, doc.claim)], grounded: true });
  }

  for (const r of ws.relations.filter((x) => x.type === "CONTRADICTS" && (used.has(x.fromClaimId) || used.has(x.toClaimId)))) {
    const a = ws.sources.find((s) => s.id === r.fromSourceId);
    const b = ws.sources.find((s) => s.id === r.toSourceId);
    const ca = a?.claims.find((c) => c.id === r.fromClaimId);
    const cb = b?.claims.find((c) => c.id === r.toClaimId);
    if (!a || !b || !ca || !cb) continue;
    sentences.push({
      text: `These sources disagree. ${r.conflictResolutionNote ?? r.rationale}`,
      citations: [claimCitation(a, ca), claimCitation(b, cb)],
      grounded: true,
    });
  }

  if (!sentences.length) {
    sentences.push({ text: "No claim in this workspace matches the question. Try different terms, or add a source that covers it.", citations: [], grounded: false });
  }
  return { question, sentences, mode: "offline", routedSourceIds: [...routed] };
}
