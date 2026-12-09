"use client";
import { anchorLabel, KIND_LABEL } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Relation, RelationType, Source } from "@/lib/types";

const ORDER: RelationType[] = ["CONTRADICTS", "SUPPORTS", "EXTENDS"];
const TITLE: Record<RelationType, string> = { CONTRADICTS: "Contradictions", SUPPORTS: "Agreements", EXTENDS: "Extensions" };

function Side({ label, source, claimId }: { label: string; source?: Source; claimId: string }) {
  const focusClaim = useStore((s) => s.focusClaim);
  const claim = source?.claims.find((c) => c.id === claimId);
  if (!source || !claim) return null;
  return (
    <button className="edge-side" onClick={() => focusClaim(claimId)}>
      <span className="mono muted">
        {label} · {KIND_LABEL[source.kind]} · {anchorLabel(claim.anchor)}
      </span>
      <span className="edge-source">{source.title}</span>
      <span className="edge-claim">{claim.text}</span>
    </button>
  );
}

export function EdgesTab({ source }: { source: Source }) {
  const ws = useStore((s) => s.workspace);
  const rels = ws.relations.filter((r) => r.fromSourceId === source.id || r.toSourceId === source.id);
  if (!rels.length)
    return <p className="muted pad">No cross-source relations yet. Relations appear when another source supports, contradicts, or extends one of these claims.</p>;

  const mineFirst = (r: Relation) =>
    r.fromSourceId === source.id
      ? { mine: r.fromClaimId, other: r.toClaimId, otherSource: r.toSourceId }
      : { mine: r.toClaimId, other: r.fromClaimId, otherSource: r.fromSourceId };

  return (
    <div className="edges">
      {ORDER.map((type) => {
        const group = rels.filter((r) => r.type === type);
        if (!group.length) return null;
        return (
          <section key={type}>
            <h4 className={`edge-group rel-${type.toLowerCase()}`}>
              <i /> {TITLE[type]} <span className="mono muted">{group.length}</span>
            </h4>
            {group.map((r) => {
              const m = mineFirst(r);
              return (
                <article key={r.id} className={`edge-card rel-${type.toLowerCase()}`}>
                  <div className="edge-pair">
                    <Side label="This source" source={source} claimId={m.mine} />
                    <span className="edge-verb mono">{type}</span>
                    <Side label="Other" source={ws.sources.find((s) => s.id === m.otherSource)} claimId={m.other} />
                  </div>
                  <p className="edge-why">{r.rationale}</p>
                  {r.conflictResolutionNote && (
                    <div className="resolution">
                      <span className="eyebrow">Resolution note</span>
                      <p>{r.conflictResolutionNote}</p>
                    </div>
                  )}
                  <span className="mono muted small">confidence {Math.round(r.confidence * 100)}%</span>
                </article>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
