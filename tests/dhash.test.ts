import { describe, expect, it } from "vitest";
import { dHash, FrameDeduplicator, hamming, HASH_SIZE } from "@/lib/video/dhash";

function gradient(seed: number, noise = 0): Uint8Array {
  const w = HASH_SIZE + 1;
  const out = new Uint8Array(w * HASH_SIZE);
  for (let y = 0; y < HASH_SIZE; y++)
    for (let x = 0; x < w; x++) {
      const v = Math.sin((x + 1) * seed + y * 0.7) * 100 + 128 + (noise ? ((x * 31 + y * 17) % 3) - 1 : 0);
      out[y * w + x] = Math.max(0, Math.min(255, Math.round(v)));
    }
  return out;
}

describe("dHash", () => {
  it("produces a 256-bit hash", () => {
    expect(dHash(gradient(1.3)).length).toBe(8);
  });
  it("is stable under tiny pixel noise", () => {
    expect(hamming(dHash(gradient(1.3)), dHash(gradient(1.3, 1)))).toBeLessThan(12);
  });
  it("separates different visual states", () => {
    expect(hamming(dHash(gradient(1.3)), dHash(gradient(2.9)))).toBeGreaterThan(40);
  });
  it("deduplicator keeps the first frame and only real transitions", () => {
    const d = new FrameDeduplicator(12);
    const frames = [gradient(1.3), gradient(1.3, 1), gradient(1.3), gradient(2.9), gradient(2.9, 1), gradient(0.4)];
    const kept = frames.map((f) => d.push(dHash(f)).keep);
    expect(kept).toEqual([true, false, false, true, false, true]);
  });
});
