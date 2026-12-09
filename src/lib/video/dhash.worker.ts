/// <reference lib="webworker" />
/**
 * Off-main-thread hashing. The main thread can only decode video frames (the
 * <video> element lives in the DOM), so it ships tiny (N+1)×N RGBA buffers here;
 * hashing + dedup decisions never block the UI.
 */
import { DEFAULT_THRESHOLD, FrameDeduplicator, dHash, lumaFromRgba } from "./dhash";

type InMsg = { type: "reset"; threshold?: number } | { type: "frame"; id: number; rgba: Uint8ClampedArray };

let dedup = new FrameDeduplicator(DEFAULT_THRESHOLD);

self.onmessage = (e: MessageEvent<InMsg>) => {
  const msg = e.data;
  if (msg.type === "reset") {
    dedup = new FrameDeduplicator(msg.threshold ?? DEFAULT_THRESHOLD);
    return;
  }
  const decision = dedup.push(dHash(lumaFromRgba(msg.rgba)));
  (self as unknown as Worker).postMessage({ id: msg.id, ...decision });
};
