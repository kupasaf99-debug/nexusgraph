"use client";
import { useEffect, useRef, useState } from "react";
import { DEMO_SUGGESTED_QUESTIONS } from "@/data/demo-workspace";
import { ApiError, KEY_ERRORS, post } from "@/lib/api";
import { toKbSources } from "@/lib/agents/knowledge-base";
import { citationLabel } from "@/lib/format";
import { answerOffline } from "@/lib/local-qa";
import { useStore } from "@/lib/store";
import type { Answer, Citation, UsageSample } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { Skeleton } from "../ui/Skeleton";

interface ServerAnswer {
  sentences: { text: string; claimIds: string[]; grounded: boolean }[];
  routedSourceIds: string[];
  usage: UsageSample[];
}

export function CommandBar() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const [loading, setLoading] = useState(false);
  const answer = useStore((s) => s.answer);
  const setAnswer = useStore((s) => s.setAnswer);
  const focusCitation = useStore((s) => s.focusCitation);
  const hasKey = useStore((s) => s.hasKey);
  const ws = useStore((s) => s.workspace);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const ask = async (question: string) => {
    const query = question.trim();
    if (!query || loading) return;
    setQ(query);
    setLoading(true);
    setAnswer(null);
    try {
      if (!hasKey) {
        setAnswer(answerOffline(ws, query));
        return;
      }
      const res = await post<ServerAnswer>("/api/ask", {
        question: query,
        kb: toKbSources(ws),
        contradictions: ws.relations
          .filter((r) => r.type === "CONTRADICTS")
          .map((r) => ({ fromClaimId: r.fromClaimId, toClaimId: r.toClaimId, note: r.conflictResolutionNote })),
      });
      useStore.getState().recordUsage(res.usage);
      const trace = res.usage.map((u) => ({
        stage: u.stage,
        model: u.model,
        detail:
          u.stage === "route"
            ? `${res.routedSourceIds.length} source${res.routedSourceIds.length === 1 ? "" : "s"}`
            : `${Math.round((u.cacheReadTokens / Math.max(1, u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens)) * 100)}% cached`,
      }));
      const claimIndex = new Map(ws.sources.flatMap((s) => s.claims.map((c) => [c.id, { c, s }] as const)));
      const a: Answer = {
        question: query,
        mode: "claude",
        routedSourceIds: res.routedSourceIds,
        trace,
        sentences: res.sentences.map((s) => ({
          text: s.text,
          grounded: s.grounded,
          citations: s.claimIds
            .flatMap((id) => {
              const hit = claimIndex.get(id);
              return hit ? [hit] : [];
            })
            .map(({ c, s: src }) => ({ claimId: c.id, sourceId: src.id, anchor: c.anchor, label: citationLabel(src, c.anchor) }) satisfies Citation),
        })),
      };
      setAnswer(a);
    } catch (e) {
      // Never leave the user with nothing: fall back to local retrieval and say why.
      const reason = e instanceof Error ? e.message : "Something went wrong";
      if (e instanceof ApiError && KEY_ERRORS.has(e.code)) useStore.getState().setHasKey(false);
      if (e instanceof ApiError && e.code === "ABORTED") return;
      setAnswer({ ...answerOffline(useStore.getState().workspace, query), notice: `Claude unavailable — ${reason} Showing local retrieval instead.` });
    } finally {
      setLoading(false);
    }
  };

  const showPanel = loading || answer || (focused && !q);

  return (
    <div className="cmdbar-wrap">
      {showPanel && (
        <div className="answer" role="region" aria-live="polite">
          {loading && (
            <div className="answer-body">
              <div className="trace mono">
                {hasKey ? (
                  <>
                    <span className="trace-step is-live"><b>ROUTE</b> haiku</span>
                    <Icon name="arrowRight" size={10} />
                    <span className="trace-step is-live"><b>ANSWER</b> sonnet · cached KB</span>
                  </>
                ) : (
                  <span className="trace-step is-live"><b>LOCAL</b> retrieval</span>
                )}
              </div>
              <Skeleton h={12} />
              <Skeleton w="85%" h={12} />
              <Skeleton w="60%" h={12} />
            </div>
          )}
          {!loading && answer && (
            <div className="answer-body">
              <div className="answer-head">
                <span className="answer-q">{answer.question}</span>
                <button className="icon-btn" aria-label="Close answer" onClick={() => setAnswer(null)}>
                  <Icon name="close" size={12} />
                </button>
              </div>
              <div className="trace mono">
                {answer.mode === "claude" && answer.trace?.length ? (
                  answer.trace.map((t, i) => (
                    <span key={i} className="trace-step">
                      {i > 0 && <Icon name="arrowRight" size={10} />}
                      <b>{t.stage.toUpperCase()}</b> {t.model.replace(/^claude-/, "")} · {t.detail}
                    </span>
                  ))
                ) : (
                  <span className="trace-step local">
                    <b>LOCAL</b> BM25 retrieval · no model call
                  </span>
                )}
                <span className="trace-step grounded">
                  {answer.sentences.filter((x) => x.grounded).length}/{answer.sentences.length} sentences cited
                </span>
              </div>
              {answer.notice && (
                <div className="banner banner-warn small">
                  <Icon name="warn" size={12} />
                  <div>{answer.notice}</div>
                </div>
              )}
              <p className="answer-text">
                {answer.sentences.map((s, i) => (
                  <span key={i} className={s.grounded ? "" : "ungrounded"} title={s.grounded ? undefined : "No valid citation — treat with caution"}>
                    {s.text}{" "}
                    {s.citations.map((c, j) => (
                      <button key={j} className="cite mono" onClick={() => focusCitation(c)}>
                        [{c.label}]
                      </button>
                    ))}{" "}
                  </span>
                ))}
              </p>
            </div>
          )}
          {!loading && !answer && (
            <div className="answer-body">
              <span className="eyebrow">Try asking</span>
              {DEMO_SUGGESTED_QUESTIONS.map((s) => (
                <button key={s} className="suggestion" onMouseDown={(e) => e.preventDefault()} onClick={() => ask(s)}>
                  <Icon name="arrowRight" size={12} /> {s}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <form
        className="cmdbar"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(q);
        }}
      >
        <span className={`neuron ${loading ? "is-thinking" : ""}`} aria-hidden>
          <Icon name="neuron" size={16} />
        </span>
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 120)}
          onKeyDown={(e) => e.key === "Escape" && (setAnswer(null), inputRef.current?.blur())}
          placeholder={hasKey ? "Ask Claude across every source…" : "Ask across every source (local retrieval in demo mode)…"}
          aria-label="Ask a question across the workspace"
          maxLength={1000}
        />
        <kbd className="mono">⌘K</kbd>
      </form>
    </div>
  );
}
