"use client";
import { useEffect, useRef, useState } from "react";
import { anchorLabel } from "@/lib/format";
import { verifyResources } from "@/lib/pipeline";
import { scrollWithin } from "@/lib/scroll";
import { useStore } from "@/lib/store";
import type { LinkStatus, Source, VisualResource } from "@/lib/types";
import { CopyButton } from "../ui/CopyButton";
import { Icon, type IconName } from "../ui/Icon";
import { SkeletonRows } from "../ui/Skeleton";

const KIND_ICON: Record<VisualResource["kind"], IconName> = { url: "link", repo: "repo", command: "terminal", tool: "gauge" };

function StatusBadge({ status }: { status?: LinkStatus }) {
  if (!status) return <span className="status status-none mono">CMD</span>;
  return <span className={`status status-${status.toLowerCase()} mono`}>{status}</span>;
}

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function LinksTab({ source }: { source: Source }) {
  const highlighted = useStore((s) => s.highlightedResourceId);
  const focusAnchor = useStore((s) => s.focusAnchor);
  const [checking, setChecking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const refs = useRef<Record<string, HTMLLIElement | null>>({});

  useEffect(() => {
    if (highlighted) scrollWithin(refs.current[highlighted]);
  }, [highlighted]);

  if (source.status === "processing" && !source.resources.length) return <SkeletonRows rows={3} />;
  if (!source.resources.length) return <p className="muted pad">No links, repos, or commands were found in this source.</p>;

  const recheck = async () => {
    setChecking(true);
    setErr(null);
    try {
      const resources = source.resources.filter((r) => r.link).map((r) => ({ ...r, link: { status: "PENDING" as const } }));
      await verifyResources(source.id, resources);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Verification failed");
    } finally {
      setChecking(false);
    }
  };

  const linkCount = source.resources.filter((r) => r.link).length;

  return (
    <div>
      <div className="tab-actions">
        <span className="mono muted">
          {source.resources.length} found · {linkCount} verifiable
        </span>
        <button className="btn small" onClick={recheck} disabled={checking || !linkCount}>
          <Icon name="refresh" size={12} /> {checking ? "Checking…" : "Re-check live"}
        </button>
      </div>
      {err && <p className="inline-error mono">{err}</p>}
      <ul className="links">
        {source.resources.map((r) => {
          const url = r.link?.finalUrl ?? r.ocrCorrectedUrl ?? undefined;
          const copyText = r.kind === "command" ? r.label.replace(/^\$\s*/, "") : url ?? r.raw;
          return (
            <li key={r.id} ref={(el) => void (refs.current[r.id] = el)} className={`link ${highlighted === r.id ? "is-highlighted" : ""}`}>
              <div className="link-head">
                <span className="link-icon">
                  <Icon name={KIND_ICON[r.kind]} size={14} />
                </span>
                <span className="link-label">{r.label}</span>
                <StatusBadge status={r.kind === "command" && !r.link ? undefined : r.link?.status} />
              </div>
              {r.link?.image && <img
                  className="link-thumb"
                  src={r.link.image}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={(e) => (e.currentTarget.style.display = "none")}
                />}
              {r.link?.title && <div className="link-title">{r.link.title}</div>}
              {r.kind === "command" ? (
                <code className="cmd mono">{r.label.startsWith("$") ? r.label : `$ ${r.label}`}</code>
              ) : (
                <div className="link-url mono">{url ?? r.raw}</div>
              )}
              {r.link?.typoFix && (
                <div className="typo mono">
                  OCR fix <s>{r.link.typoFix.from}</s> → {r.link.typoFix.to}
                </div>
              )}
              {r.link?.status === "REDIRECTED" && r.ocrCorrectedUrl && r.link.finalUrl !== r.ocrCorrectedUrl && (
                <div className="typo mono">from {r.ocrCorrectedUrl}</div>
              )}
              {r.link?.error && <div className="typo mono err">{r.link.error}</div>}
              <div className="link-foot mono">
                <button className="ts" onClick={() => focusAnchor(source.id, r.anchor, { resourceId: r.id, tab: "links" })}>
                  {anchorLabel(r.anchor)}
                </button>
                <span>{r.origin}</span>
                <span>conf {Math.round(r.confidence * 100)}%</span>
                {r.link?.httpStatus ? <span>HTTP {r.link.httpStatus}</span> : null}
                <span className="spacer" />
                <CopyButton text={copyText} label={r.kind === "command" ? "Copy command" : "Copy URL"} />
                {url && r.link?.status !== "INVALID" && (
                  <a className="icon-btn" href={url} target="_blank" rel="noopener noreferrer nofollow" aria-label={`Open ${host(url)}`}>
                    <Icon name="external" size={14} />
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
