"use client";
import { useEffect, useMemo, useRef } from "react";
import { formatTimestamp } from "@/lib/format";
import { scrollWithin } from "@/lib/scroll";
import { useStore } from "@/lib/store";
import type { Source } from "@/lib/types";

export function VideoPane({ source, onTime }: { source: Source; onTime: (t: number) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const seek = useStore((s) => s.seek);
  const relations = useStore((s) => s.workspace.relations);
  const focusAnchor = useStore((s) => s.focusAnchor);
  const highlighted = useStore((s) => s.highlightedClaimId);

  useEffect(() => {
    const v = ref.current;
    if (!v || !seek || seek.sourceId !== source.id || seek.anchor.seconds === undefined) return;
    const go = () => {
      v.currentTime = seek.anchor.seconds!;
      v.play().catch(() => undefined);
    };
    if (v.readyState >= 1) go();
    else v.addEventListener("loadedmetadata", go, { once: true });
  }, [seek, source.id]);

  const duration = source.durationSec ?? Math.max(1, ...source.claims.map((c) => c.anchor.seconds ?? 0)) + 5;
  const conflictClaims = useMemo(
    () => new Set(relations.filter((r) => r.type === "CONTRADICTS").flatMap((r) => [r.fromClaimId, r.toClaimId])),
    [relations],
  );

  return (
    <div className="media">
      {source.mediaUrl ? (
        <video
          ref={ref}
          className="video"
          src={source.mediaUrl}
          controls
          playsInline
          preload="metadata"
          onTimeUpdate={(e) => onTime(e.currentTarget.currentTime)}
        />
      ) : (
        <div className="video placeholder">
          <span className="mono muted">Media isn&apos;t kept in browser storage. Re-add the file to play it; claims and links stay intact.</span>
        </div>
      )}
      <div className="timeline" aria-label="Claim and resource timeline">
        {source.claims.map((c) => (
          <button
            key={c.id}
            className={`tick ${conflictClaims.has(c.id) ? "tick-conflict" : ""} ${highlighted === c.id ? "is-active" : ""}`}
            style={{ left: `${((c.anchor.seconds ?? 0) / duration) * 100}%` }}
            title={`${formatTimestamp(c.anchor.seconds ?? 0)} · ${c.text}`}
            onClick={() => focusAnchor(source.id, c.anchor, { claimId: c.id })}
          />
        ))}
        {source.resources.map((r) => (
          <button
            key={r.id}
            className="tick tick-resource"
            style={{ left: `${((r.anchor.seconds ?? 0) / duration) * 100}%` }}
            title={`${formatTimestamp(r.anchor.seconds ?? 0)} · ${r.label}`}
            onClick={() => focusAnchor(source.id, r.anchor, { resourceId: r.id })}
          />
        ))}
      </div>
    </div>
  );
}

function highlight(text: string, quote: string | undefined) {
  if (!quote) return text;
  const i = text.indexOf(quote);
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark>{quote}</mark>
      {text.slice(i + quote.length)}
    </>
  );
}

export function ReaderPane({ source }: { source: Source }) {
  const seek = useStore((s) => s.seek);
  const highlighted = useStore((s) => s.highlightedClaimId);
  const quote = source.claims.find((c) => c.id === highlighted)?.evidenceQuote;
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (!seek || seek.sourceId !== source.id || !seek.anchor.page) return;
    scrollWithin(pageRefs.current[seek.anchor.page - 1], ".reader", "start");
  }, [seek, source.id]);

  if (!source.pages?.length) {
    return (
      <div className="media">
        <div className="reader placeholder mono muted">No text preview stored for this source.</div>
      </div>
    );
  }
  return (
    <div className="media">
      <div className="reader">
        {source.pages.map((p, i) => (
          <div key={i} className="page" ref={(el) => void (pageRefs.current[i] = el)}>
            <span className="page-no mono">p.{i + 1}</span>
            <div className="page-text">{highlight(p, quote)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
