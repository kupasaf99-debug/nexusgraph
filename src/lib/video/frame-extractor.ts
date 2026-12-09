/**
 * Stage 1 — Client-side perceptual video frame deduplicator.
 *
 * Seeks a local video at a fixed interval and draws each sample twice:
 *   - into a (N+1)×N canvas → RGBA sent to the dHash worker
 *   - into a ≤ maxWidth canvas → JPEG kept only if the worker says "new visual state"
 * Only kept keyframes (with exact timestamps) are sent to Claude.
 *
 * Robustness: per-seek timeouts, MediaRecorder WebMs with duration=Infinity,
 * main-thread hashing fallback if Workers are unavailable, and guaranteed
 * cleanup of the worker, the <video> element and the object URL.
 */
import type { FrameStats } from "../types";
import { DEFAULT_THRESHOLD, dHash, FrameDeduplicator, HASH_SIZE, lumaFromRgba } from "./dhash";

export interface Keyframe {
  t: number;
  dataUrl: string;
  distance: number;
}

export interface ExtractOptions {
  intervalSec?: number;
  threshold?: number;
  maxWidth?: number;
  maxKeyframes?: number;
  maxSamples?: number;
  jpegQuality?: number;
  onProgress?: (p: { done: number; total: number; kept: number }) => void;
  signal?: AbortSignal;
}

export interface ExtractResult {
  keyframes: Keyframe[];
  durationSec: number;
  stats: FrameStats;
}

const SEEK_TIMEOUT_MS = 8000;

function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    v.preload = "auto";
    v.muted = true;
    v.playsInline = true;
    v.src = url;
    const timer = setTimeout(() => reject(new Error("Timed out reading the video. The file may be corrupt.")), 15_000);
    v.onloadeddata = () => {
      clearTimeout(timer);
      resolve(v);
    };
    v.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Your browser can't decode this video (try H.264 .mp4 or VP9 .webm)."));
    };
  });
}

function seek(v: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      v.removeEventListener("seeked", onSeeked);
      v.removeEventListener("error", onError);
    };
    const onSeeked = () => (cleanup(), resolve());
    const onError = () => (cleanup(), reject(new Error("The video failed while seeking.")));
    const timer = setTimeout(() => (cleanup(), reject(new Error(`Seeking to ${t.toFixed(1)}s timed out.`))), SEEK_TIMEOUT_MS);
    v.addEventListener("seeked", onSeeked);
    v.addEventListener("error", onError);
    v.currentTime = t;
  });
}

/** MediaRecorder WebMs report duration=Infinity until you seek past the end. */
async function resolveDuration(v: HTMLVideoElement): Promise<number> {
  if (Number.isFinite(v.duration) && v.duration > 0) return v.duration;
  await new Promise<void>((resolve) => {
    const done = () => {
      v.removeEventListener("durationchange", check);
      resolve();
    };
    const check = () => Number.isFinite(v.duration) && done();
    v.addEventListener("durationchange", check);
    setTimeout(done, 5000);
    v.currentTime = 1e7;
  });
  return Number.isFinite(v.duration) ? v.duration : 0;
}

/** Hashes on a Worker when possible, otherwise on the main thread (same algorithm, same results). */
function createHasher(threshold: number) {
  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL("./dhash.worker.ts", import.meta.url), { type: "module" });
  } catch {
    worker = null;
  }
  const local = new FrameDeduplicator(threshold);
  const pending = new Map<number, { resolve: (d: { keep: boolean; distance: number }) => void; reject: (e: Error) => void }>();
  if (worker) {
    worker.postMessage({ type: "reset", threshold });
    worker.onmessage = (e: MessageEvent<{ id: number; keep: boolean; distance: number }>) => {
      pending.get(e.data.id)?.resolve(e.data);
      pending.delete(e.data.id);
    };
    worker.onerror = () => {
      for (const p of pending.values()) p.reject(new Error("Frame hashing worker crashed."));
      pending.clear();
    };
  }
  return {
    usesWorker: !!worker,
    push(id: number, rgba: Uint8ClampedArray): Promise<{ keep: boolean; distance: number }> {
      if (!worker) return Promise.resolve(local.push(dHash(lumaFromRgba(rgba))));
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker!.postMessage({ type: "frame", id, rgba }, [rgba.buffer]);
      });
    },
    dispose() {
      worker?.terminate();
      pending.clear();
    },
  };
}

export async function extractKeyframes(file: File | Blob | string, opts: ExtractOptions = {}): Promise<ExtractResult> {
  const threshold = opts.threshold ?? DEFAULT_THRESHOLD;
  const maxWidth = opts.maxWidth ?? 1024;
  const maxKeyframes = opts.maxKeyframes ?? 20;
  const maxSamples = opts.maxSamples ?? 900;

  const ownsUrl = typeof file !== "string";
  const url = ownsUrl ? URL.createObjectURL(file) : file;
  let video: HTMLVideoElement | null = null;
  let hasher: ReturnType<typeof createHasher> | null = null;

  try {
    video = await loadVideo(url);
    const duration = await resolveDuration(video);
    if (!duration) throw new Error("Could not read the video duration.");
    if (!video.videoWidth) throw new Error("This file has no video track (audio-only?). Paste a transcript instead.");

    // Long videos: widen the interval so we never take more than maxSamples seeks.
    const interval = Math.max(opts.intervalSec ?? 1, duration / maxSamples);
    const total = Math.max(1, Math.ceil(duration / interval)); // samples at t = 0, interval, … < duration

    const hashCanvas = document.createElement("canvas");
    hashCanvas.width = HASH_SIZE + 1;
    hashCanvas.height = HASH_SIZE;
    const hctx = hashCanvas.getContext("2d", { willReadFrequently: true })!;

    const scale = Math.min(1, maxWidth / video.videoWidth);
    const frameCanvas = document.createElement("canvas");
    frameCanvas.width = Math.round(video.videoWidth * scale);
    frameCanvas.height = Math.round(video.videoHeight * scale);
    const fctx = frameCanvas.getContext("2d")!;

    hasher = createHasher(threshold);
    const keyframes: Keyframe[] = [];
    for (let i = 0; i < total; i++) {
      if (opts.signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const t = Math.min(i * interval, Math.max(0, duration - 0.05));
      await seek(video, t);
      hctx.drawImage(video, 0, 0, hashCanvas.width, hashCanvas.height);
      const rgba = hctx.getImageData(0, 0, hashCanvas.width, hashCanvas.height).data;
      const decision = await hasher.push(i, rgba);
      if (decision.keep) {
        fctx.drawImage(video, 0, 0, frameCanvas.width, frameCanvas.height);
        keyframes.push({ t: Math.round(t * 10) / 10, dataUrl: frameCanvas.toDataURL("image/jpeg", opts.jpegQuality ?? 0.72), distance: decision.distance });
      }
      opts.onProgress?.({ done: i + 1, total, kept: keyframes.length });
    }

    return {
      keyframes: downsampleKeyframes(keyframes, maxKeyframes),
      durationSec: duration,
      stats: { sampled: total, kept: keyframes.length, skipped: total - keyframes.length, hashBits: HASH_SIZE * HASH_SIZE, threshold },
    };
  } finally {
    hasher?.dispose();
    if (video) {
      video.removeAttribute("src");
      video.load();
    }
    if (ownsUrl) URL.revokeObjectURL(url);
  }
}

/** If a long video yields too many transitions, keep the first frame plus the most distinct ones, in time order. */
export function downsampleKeyframes<T extends { t: number; distance: number }>(frames: T[], max: number): T[] {
  if (frames.length <= max) return frames;
  const [first, ...rest] = frames;
  const picked = [...rest].sort((a, b) => b.distance - a.distance).slice(0, Math.max(0, max - 1));
  return [first, ...picked].sort((a, b) => a.t - b.t);
}
