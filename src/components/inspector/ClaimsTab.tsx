"use client";
import { useEffect, useMemo, useRef } from "react";
import { anchorLabel, KIND_LABEL } from "@/lib/format";
import { scrollWithin } from "@/lib/scroll";
import { useStore } from "@/lib/store";
import type { Source } from "@/lib/types";
import { SkeletonRows } from "../ui/Skeleton";

export function ClaimsTab({ source, currentTime }: { source: Source; currentTime: number }) {
  const ws = useStore((s) => s.workspace);
  const highlighted = useStore((s) => s.highlightedClaimId);
  const focusAnchor = useStore((s) => s.focusAnchor);
  const focusClaim = useStore((s) => s.focusClaim);
  const rowRefs = useRef<Record<string, HTMLLIElement | null>>({});

  const relByClaim = useMemo(() => {
    const m = new Map<string, { type: string; otherClaimId: string; otherSourceId: string }[]>();
    for (const r of ws.relations) {
      if (r.fromSourceId === source.id) m.set(r.fromClaimId, [...(m.get(r.fromClaimId) ?? []), { type: r.type, otherClaimId: r.toClaimId, otherSourceId: r.toSourceId }]);
      if (r.toSourceId === source.id) m.set(r.toClaimId, [...(m.get(r.toClaimId) ?? []), { type: r.type, otherClaimId: r.fromClaimId, otherSourceId: r.fromSourceId }]);
    }
    return m;
  }, [ws.relations, source.id]);

  const playing = useMemo(() => {
    if (source.kind !== "video") return null;
    let active: string | null = null;
    for (const c of source.claims) if ((c.anchor.seconds ?? 0) <= currentTime + 0.25) active = c.id;
    return active;
  }, [source, currentTime]);

  useEffect(() => {
    if (highlighted) scrollWithin(rowRefs.current[highlighted]);
  }, [highlighted]);

  if (source.status === "processing") return <SkeletonRows rows={5} />;
  if (!source.claims.length) return <p className="muted pad">No claims extracted.</p>;

  return (
    <ol className="claims">
      {source.claims.map((c) => {
        const rels = relByClaim.get(c.id) ?? [];
        return (
          <li
            key={c.id}
            ref={(el) => void (rowRefs.current[c.id] = el)}
            className={`claim ${highlighted === c.id ? "is-highlighted" : ""} ${playing === c.id ? "is-playing" : ""}`}
          >
            <button className="ts mono" onClick={() => focusAnchor(source.id, c.anchor, { claimId: c.id })} title="Jump to this moment">
              {anchorLabel(c.anchor)}
            </button>
            <div className="claim-body">
              <p className="claim-text">{c.text}</p>
              <blockquote className="quote">{c.evidenceQuote}</blockquote>
              {rels.length > 0 && (
                <div className="rel-chips">
                  {rels.map((r, i) => {
                    const other = ws.sources.find((s) => s.id === r.otherSourceId);
                    const oc = other?.claims.find((x) => x.id === r.otherClaimId);
                    if (!other || !oc) return null;
                    return (
                      <button key={i} className={`rel-chip rel-${r.type.toLowerCase()} mono`} onClick={() => focusClaim(oc.id)}>
                        {r.type} · {KIND_LABEL[other.kind]} {anchorLabel(oc.anchor)}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
