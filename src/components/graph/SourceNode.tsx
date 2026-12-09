"use client";
import { Handle, type Node, type NodeProps, Position } from "@xyflow/react";
import { memo } from "react";
import { formatTimestamp, KIND_LABEL } from "@/lib/format";
import { type Job, PIPELINE_STEPS } from "@/lib/store";
import type { Source } from "@/lib/types";
import { Icon, type IconName } from "../ui/Icon";

export type SourceNodeData = {
  source: Source;
  index: number;
  verified: number;
  conflicts: number;
  conflictClaimIds: string[];
  dimmed: boolean;
  selected: boolean;
  related: boolean;
  job?: Job;
};

export type SourceFlowNode = Node<SourceNodeData, "source">;

const KIND_ICON: Record<Source["kind"], IconName> = { video: "film", article: "doc", pdf: "doc", url: "globe" };

/** Thin "signal strip": where in the source its claims and links sit. */
function SignalStrip({ source, conflictClaimIds }: { source: Source; conflictClaimIds: string[] }) {
  const span =
    source.kind === "video"
      ? Math.max(1, source.durationSec ?? Math.max(1, ...source.claims.map((c) => c.anchor.seconds ?? 0)) + 1)
      : Math.max(1, source.pages?.length ?? Math.max(1, ...source.claims.map((c) => c.anchor.page ?? 1)));
  const pos = (a: { seconds?: number; page?: number }) =>
    source.kind === "video" ? ((a.seconds ?? 0) / span) * 100 : (((a.page ?? 1) - 0.5) / span) * 100;
  const conflicts = new Set(conflictClaimIds);
  return (
    <div className="strip-signal" aria-hidden>
      {source.claims.map((c) => (
        <i key={c.id} className={conflicts.has(c.id) ? "c" : ""} style={{ left: `${pos(c.anchor)}%` }} />
      ))}
      {source.resources.map((r) => (
        <b key={r.id} style={{ left: `${pos(r.anchor)}%` }} />
      ))}
    </div>
  );
}

export function Stepper({ job }: { job?: Job }) {
  const step = job?.step ?? 0;
  return (
    <div className="stepper" role="progressbar" aria-valuenow={step + 1} aria-valuemax={PIPELINE_STEPS.length}>
      <div className="stepper-track">
        {PIPELINE_STEPS.map((s, i) => (
          <span key={s} className={i < step ? "done" : i === step ? "active" : ""} />
        ))}
      </div>
      <div className="stepper-label mono">
        <span className="led led-busy" />
        {PIPELINE_STEPS[step]?.toUpperCase()} · {job?.stage ?? "Queued"}
      </div>
    </div>
  );
}

function SourceNodeImpl({ data }: NodeProps<SourceFlowNode>) {
  const { source: s, index, verified, conflicts, conflictClaimIds, dimmed, selected, related, job } = data;
  const processing = s.status === "processing";
  const led = processing ? "led-busy" : s.status === "error" ? "led-bad" : conflicts ? "led-conflict" : "led-ok";
  return (
    <div
      className={[
        "gnode",
        `kind-${s.kind}`,
        selected && "is-selected",
        related && "is-related",
        dimmed && "is-dimmed",
        processing && "is-processing",
        s.status === "error" && "is-error",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <Handle type="target" position={Position.Left} className="ghandle" isConnectable={false} />
      <span className="corner tl" />
      <span className="corner br" />
      <div className="gnode-top">
        <span className="badge">
          <Icon name={KIND_ICON[s.kind]} size={11} />
          {KIND_LABEL[s.kind]}
        </span>
        <span className="mono node-id">SRC·{String(index + 1).padStart(2, "0")}</span>
        <span className="spacer" />
        {s.kind === "video" && s.durationSec ? <span className="mono muted small">{formatTimestamp(s.durationSec)}</span> : null}
        <span className={`led ${led}`} title={processing ? "Processing" : conflicts ? `${conflicts} contradiction(s)` : "Ready"} />
      </div>
      <div className="gnode-title">{s.title}</div>

      {processing ? (
        <Stepper job={job} />
      ) : s.status === "error" ? (
        <div className="gnode-error mono">{s.error ?? "Failed"}</div>
      ) : (
        <>
          <SignalStrip source={s} conflictClaimIds={conflictClaimIds} />
          <div className="gnode-stats">
            <div>
              <b className="mono">{s.claims.length}</b>
              <span>claims</span>
            </div>
            <div>
              <b className="mono">{s.resources.length}</b>
              <span>links</span>
            </div>
            <div className={verified ? "ok" : ""}>
              <b className="mono">{verified}</b>
              <span>verified</span>
            </div>
            {conflicts > 0 && (
              <div className="bad">
                <b className="mono">{conflicts}</b>
                <span>conflict</span>
              </div>
            )}
          </div>
        </>
      )}
      {s.frameStats && !processing && (
        <div className="gnode-foot mono">
          dHash · {s.frameStats.kept}/{s.frameStats.sampled} frames kept
        </div>
      )}
      {s.warning && !processing && <div className="gnode-foot mono warn">partial · see inspector</div>}
      <Handle type="source" position={Position.Right} className="ghandle" isConnectable={false} />
    </div>
  );
}

export const SourceNode = memo(SourceNodeImpl);
