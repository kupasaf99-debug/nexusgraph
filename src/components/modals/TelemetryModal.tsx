"use client";
import { compactNumber } from "@/lib/format";
import { useStore } from "@/lib/store";
import { sampleCost, summarize } from "@/lib/telemetry";
import type { UsageSample } from "@/lib/types";
import { Modal } from "./Modal";

const STAGES: UsageSample["stage"][] = ["ingest", "synthesize", "route", "answer"];

export function TelemetryModal() {
  const telemetry = useStore((s) => s.telemetry);
  const ws = useStore((s) => s.workspace);
  const t = summarize(telemetry);
  const rows = telemetry.samples.slice(-12).reverse();

  const resources = ws.sources.flatMap((s) => s.resources);
  const checkable = resources.filter((r) => r.link);
  const verified = checkable.filter((r) => r.link?.status === "LIVE" || r.link?.status === "REDIRECTED").length;
  const ocrFixes = checkable.filter((r) => r.link?.typoFix).length;
  const claims = ws.sources.reduce((a, s) => a + s.claims.length, 0);
  const conflicts = ws.relations.filter((r) => r.type === "CONTRADICTS").length;

  const byStage = STAGES.map((stage) => {
    const xs = telemetry.samples.filter((s) => s.stage === stage);
    const prompt = xs.reduce((a, s) => a + s.inputTokens + s.cacheReadTokens + s.cacheWriteTokens, 0);
    const cached = xs.reduce((a, s) => a + s.cacheReadTokens, 0);
    return { stage, calls: xs.length, prompt, cached, out: xs.reduce((a, s) => a + s.outputTokens, 0), cost: xs.reduce((a, s) => a + sampleCost(s), 0) };
  });
  const maxPrompt = Math.max(1, ...byStage.map((b) => b.prompt));

  const stat = (label: string, value: string, note: string, tone = "") => (
    <div className={`stat ${tone}`}>
      <span className="eyebrow">{label}</span>
      <span className="stat-value mono">{value}</span>
      <span className="mono muted small">{note}</span>
    </div>
  );

  return (
    <Modal title="Telemetry" onClose={() => useStore.getState().openModal(null)} width={720}>
      <section className="tm-section">
        <span className="eyebrow">Model usage</span>
        <div className="stats">
          {stat("Tokens", compactNumber(t.total), `${compactNumber(t.input + t.cacheRead + t.cacheWrite)} prompt · ${compactNumber(t.output)} out`)}
          {stat("Cache hit rate", `${Math.round(t.cacheHitRate * 100)}%`, `${compactNumber(t.cacheRead)} read · ${compactNumber(t.cacheWrite)} written`, t.cacheRead ? "tone-ok" : "")}
          {stat("Est. spend", `$${t.cost.toFixed(3)}`, `saved $${t.saved.toFixed(3)} via caching · ${t.calls} calls`)}
        </div>
      </section>

      <section className="tm-section">
        <span className="eyebrow">Workspace signal</span>
        <div className="stats">
          {stat(
            "Frames",
            `${compactNumber(t.framesSkipped)}`,
            telemetry.framesSampled ? `skipped of ${telemetry.framesSampled} · ${Math.round((t.framesSkipped / telemetry.framesSampled) * 100)}% never sent` : "no videos yet",
          )}
          {stat("Verified links", `${verified}/${checkable.length}`, `${ocrFixes} OCR fix${ocrFixes === 1 ? "" : "es"} · ${resources.length - checkable.length} commands/tools`, verified ? "tone-ok" : "")}
          {stat("Claims", String(claims), `${ws.relations.length} relations · ${conflicts} contradiction${conflicts === 1 ? "" : "s"}`)}
        </div>
      </section>

      <section className="tm-section">
        <span className="eyebrow">By stage · prompt tokens (cached share filled)</span>
        <div className="stage-bars">
          {byStage.map((b) => (
            <div key={b.stage} className="stage-bar mono">
              <span className="stage-name">{b.stage}</span>
              <span className="bar">
                <span className="bar-total" style={{ width: `${(b.prompt / maxPrompt) * 100}%` }}>
                  <span className="bar-cached" style={{ width: `${b.prompt ? (b.cached / b.prompt) * 100 : 0}%` }} />
                </span>
              </span>
              <span className="muted">
                {b.calls} call{b.calls === 1 ? "" : "s"} · {compactNumber(b.prompt)} · ${b.cost.toFixed(3)}
              </span>
            </div>
          ))}
        </div>
      </section>

      <details className="tm-raw">
        <summary className="mono">Recent calls ({telemetry.samples.length})</summary>
        <table className="table mono">
          <thead>
            <tr>
              <th>Stage</th>
              <th>Model</th>
              <th>In</th>
              <th>Cache R/W</th>
              <th>Out</th>
              <th>$</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted">
                  No model calls yet. Add a source or ask a question with an API key.
                </td>
              </tr>
            ) : (
              rows.map((s, i) => (
                <tr key={i}>
                  <td>{s.stage}</td>
                  <td>{s.model}</td>
                  <td>{compactNumber(s.inputTokens)}</td>
                  <td>
                    {compactNumber(s.cacheReadTokens)}/{compactNumber(s.cacheWriteTokens)}
                  </td>
                  <td>{compactNumber(s.outputTokens)}</td>
                  <td>{sampleCost(s).toFixed(4)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </details>
      <p className="mono muted small">
        Costs are estimates from list prices in src/lib/telemetry.ts. Frame counts come from the dHash deduplicator (demo values are its real output on the bundled videos).
      </p>
    </Modal>
  );
}
