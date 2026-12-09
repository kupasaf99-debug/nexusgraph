/**
 * Perceptual difference hash (dHash).
 *
 * The frame is downsampled to (N+1)×N grayscale; each bit records whether a pixel
 * is brighter than its right neighbour. Gradients survive compression noise,
 * cursor blinks and tiny animations, but change completely on a slide change, a
 * new browser tab or a cleared terminal. N = 16 gives a 256-bit hash, which keeps
 * similar-looking bullet slides apart (8×8 merges them).
 */

export const HASH_SIZE = 16;
export const DEFAULT_THRESHOLD = 12; // bits out of 256 (~4.7%)

/** Rec. 601 luma from an RGBA buffer already scaled to (size+1)×size. */
export function lumaFromRgba(rgba: Uint8ClampedArray, size = HASH_SIZE): Uint8Array {
  const w = size + 1;
  const out = new Uint8Array(w * size);
  for (let i = 0; i < out.length; i++) {
    const o = i * 4;
    out[i] = (rgba[o] * 299 + rgba[o + 1] * 587 + rgba[o + 2] * 114) / 1000;
  }
  return out;
}

/** Returns the hash as an array of 32-bit words (size*size/32 words). */
export function dHash(luma: Uint8Array, size = HASH_SIZE): Uint32Array {
  const w = size + 1;
  const words = new Uint32Array(Math.ceil((size * size) / 32));
  let bit = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (luma[y * w + x] > luma[y * w + x + 1]) words[bit >>> 5] |= 1 << (31 - (bit & 31));
      bit++;
    }
  }
  return words;
}

function popcount32(n: number): number {
  n = n - ((n >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

export function hamming(a: Uint32Array, b: Uint32Array): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += popcount32((a[i] ^ b[i]) >>> 0);
  return d;
}

export interface DedupDecision {
  index: number;
  keep: boolean;
  distance: number;
}

/**
 * Streaming deduplicator: compares each frame with the last KEPT frame (not the
 * previous frame), so slow drifts (scrolling, typing) still accumulate into a
 * transition instead of being skipped forever.
 */
export class FrameDeduplicator {
  private last: Uint32Array | null = null;
  private index = 0;
  constructor(private threshold = DEFAULT_THRESHOLD) {}

  push(hash: Uint32Array): DedupDecision {
    const distance = this.last ? hamming(hash, this.last) : Number.POSITIVE_INFINITY;
    const keep = distance > this.threshold;
    if (keep) this.last = hash;
    return { index: this.index++, keep, distance: Number.isFinite(distance) ? distance : -1 };
  }
}
