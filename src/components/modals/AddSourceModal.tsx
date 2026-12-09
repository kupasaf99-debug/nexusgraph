"use client";
import { useEffect, useRef, useState } from "react";
import { post } from "@/lib/api";
import { formatTimestamp } from "@/lib/format";
import { extractPdfPages } from "@/lib/pdf/pdf-text";
import { ingestPrepared, type PreparedSource } from "@/lib/pipeline";
import { useStore } from "@/lib/store";
import { type ExtractResult, extractKeyframes } from "@/lib/video/frame-extractor";
import { parseTranscript } from "@/lib/video/transcript";
import { Icon } from "../ui/Icon";
import { Modal } from "./Modal";

type Mode = "video" | "pdf" | "url";

function Dropzone({ accept, hint, onFile }: { accept: string; hint: string; onFile: (f: File) => void }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      className={`dropzone ${over ? "is-over" : ""}`}
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onFile(f);
      }}
      onClick={() => input.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
    >
      <Icon name="upload" size={18} />
      <span>Drop a file or click to browse</span>
      <span className="mono muted small">{hint}</span>
      <input ref={input} type="file" accept={accept} hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
    </div>
  );
}

export function AddSourceModal() {
  const close = () => useStore.getState().openModal(null);
  const hasKey = useStore((s) => s.hasKey);
  const [mode, setMode] = useState<Mode>("video");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // video
  const [progress, setProgress] = useState<{ done: number; total: number; kept: number } | null>(null);
  const [frames, setFrames] = useState<ExtractResult | null>(null);
  const [transcriptText, setTranscriptText] = useState("");
  const abort = useRef<AbortController | null>(null);
  // pdf
  const [pdfPages, setPdfPages] = useState<string[] | null>(null);
  // url
  const [url, setUrl] = useState("");

  useEffect(() => () => abort.current?.abort(), []);

  const reset = (m: Mode) => {
    abort.current?.abort();
    setMode(m);
    setFile(null);
    setFrames(null);
    setProgress(null);
    setPdfPages(null);
    setError(null);
    setTitle("");
  };

  const onVideo = async (f: File) => {
    if (!/\.(mp4|mov|webm|m4v)$/i.test(f.name) && !f.type.startsWith("video/")) return setError("Use an .mp4, .mov or .webm file.");
    setError(null);
    setFile(f);
    setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
    setFrames(null);
    abort.current?.abort();
    abort.current = new AbortController();
    try {
      const res = await extractKeyframes(f, { onProgress: setProgress, signal: abort.current.signal });
      setFrames(res);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    }
  };

  const onPdf = async (f: File) => {
    setError(null);
    setFile(f);
    setBusy(true);
    try {
      const { title: t, pages } = await extractPdfPages(f);
      if (!pages.some((p) => p.length > 40)) throw new Error("This PDF has no extractable text layer (scanned image?).");
      setTitle(t);
      setPdfPages(pages);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const needKey = () => {
    if (hasKey) return false;
    useStore.getState().openModal("key", "Ingestion calls Claude, so it needs an API key. The demo workspace and local frame dedup work without one.");
    return true;
  };

  const submit = async () => {
    if (needKey()) return;
    setError(null);
    let prep: PreparedSource;
    try {
      if (mode === "video") {
        if (!file || !frames) return;
        const transcript = parseTranscript(transcriptText);
        prep = {
          kind: "video",
          title: title || file.name,
          origin: file.name,
          mediaUrl: URL.createObjectURL(file),
          durationSec: Math.round(frames.durationSec),
          frames: frames.keyframes.map((k) => ({ t: k.t, dataUrl: k.dataUrl })),
          frameStats: frames.stats,
          transcript: transcript.length ? transcript : undefined,
        };
      } else if (mode === "pdf") {
        if (!file || !pdfPages) return;
        prep = { kind: "pdf", title: title || file.name, origin: file.name, pages: pdfPages };
      } else {
        setBusy(true);
        const page = await post<{ url: string; title: string; pages: string[] }>("/api/fetch-url", { url });
        prep = { kind: "url", title: title || page.title, origin: page.url, pages: page.pages };
      }
    } catch (e) {
      setBusy(false);
      return setError((e as Error).message);
    }
    setBusy(false);
    close();
    ingestPrepared(prep).catch(() => undefined); // errors are shown on the node + inspector
  };

  const canSubmit =
    !busy && (mode === "video" ? !!frames : mode === "pdf" ? !!pdfPages : /^\S+\.\S+/.test(url.trim()));

  return (
    <Modal title="Add Source" onClose={close} width={620}>
      <div className="seg" role="tablist">
        {(["video", "pdf", "url"] as Mode[]).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? "is-active" : ""} onClick={() => reset(m)}>
            {m === "video" ? "Video" : m === "pdf" ? "PDF" : "URL"}
          </button>
        ))}
      </div>

      {mode === "video" && (
        <>
          {!file ? (
            <Dropzone accept="video/mp4,video/quicktime,video/webm,.mov,.mp4,.webm" hint=".mp4 · .mov · .webm — frames never leave your browser until you ingest" onFile={onVideo} />
          ) : (
            <div className="dedup">
              <div className="dedup-head mono">
                <span>{file.name}</span>
                <span className="muted">
                  {progress ? `${progress.done}/${progress.total} sampled · ${progress.kept} kept` : "Loading…"}
                </span>
              </div>
              <div className="progress">
                <span style={{ width: `${progress ? (progress.done / progress.total) * 100 : 2}%` }} />
              </div>
              {frames && (
                <>
                  <div className="strip">
                    {frames.keyframes.map((k) => (
                      <figure key={k.t}>
                        <img src={k.dataUrl} alt={`Keyframe at ${formatTimestamp(k.t)}`} />
                        <figcaption className="mono">{formatTimestamp(k.t)}</figcaption>
                      </figure>
                    ))}
                  </div>
                  <p className="mono muted small">
                    {frames.stats.sampled} frames sampled → {frames.stats.kept} visual transitions ({frames.stats.skipped} near-duplicates skipped
                    {frames.stats.kept > frames.keyframes.length ? `, ${frames.keyframes.length} most distinct sent` : ""}).
                  </p>
                </>
              )}
            </div>
          )}
          <label className="field">
            <span className="eyebrow">Transcript (optional)</span>
            <textarea
              className="input mono"
              rows={4}
              value={transcriptText}
              onChange={(e) => setTranscriptText(e.target.value)}
              placeholder={"Paste WebVTT / SRT, or lines like:\n01:12 For an echo server, work-stealing wins…"}
            />
          </label>
          <label className="file-link mono small">
            <input
              type="file"
              accept=".vtt,.srt,.txt"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setTranscriptText(await f.text());
              }}
            />
            or load a .vtt / .srt file
          </label>
        </>
      )}

      {mode === "pdf" &&
        (!file ? (
          <Dropzone accept="application/pdf,.pdf" hint="Text is extracted per page in your browser" onFile={onPdf} />
        ) : (
          <div className="dedup">
            <div className="dedup-head mono">
              <span>{file.name}</span>
              <span className="muted">{busy ? "Extracting text…" : pdfPages ? `${pdfPages.length} pages` : ""}</span>
            </div>
            {pdfPages && <p className="page-preview">{pdfPages[0]?.slice(0, 280)}…</p>}
          </div>
        ))}

      {mode === "url" && (
        <label className="field">
          <span className="eyebrow">Article or page URL</span>
          <input className="input mono" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" autoFocus />
          <span className="mono muted small">Fetched server-side through the SSRF guard (public hosts only, 2 MB cap).</span>
        </label>
      )}

      {(mode !== "url" ? file : true) && (
        <label className="field">
          <span className="eyebrow">Title</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Auto-detected" />
        </label>
      )}

      {error && <p className="inline-error mono">{error}</p>}

      <div className="modal-foot">
        <span className="mono muted small">{hasKey ? "Pipeline: ingest → verify → synthesize" : "API key required to ingest"}</span>
        <span className="spacer" />
        <button className="btn" onClick={close}>
          Cancel
        </button>
        <button className="btn primary" disabled={!canSubmit} onClick={submit}>
          {busy ? "Working…" : "Ingest with Claude"}
        </button>
      </div>
    </Modal>
  );
}
