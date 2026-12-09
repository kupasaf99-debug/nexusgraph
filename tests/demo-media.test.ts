/** Keeps demo-workspace.ts honest against the actual bundled MP4s. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createDemoWorkspace } from "@/data/demo-workspace";

function mp4Duration(path: string): number {
  const buf = readFileSync(path);
  const i = buf.indexOf("mvhd");
  if (i < 0) throw new Error("no mvhd box");
  const version = buf[i + 4];
  const base = i + 8;
  return version === 1
    ? Number(buf.readBigUInt64BE(base + 20)) / buf.readUInt32BE(base + 16)
    : buf.readUInt32BE(base + 12) / buf.readUInt32BE(base + 8);
}

describe("demo media", () => {
  const ws = createDemoWorkspace();
  for (const s of ws.sources.filter((x) => x.kind === "video")) {
    it(`${s.id}: duration, anchors and frame stats match ${s.mediaUrl}`, () => {
      const d = mp4Duration(`public${s.mediaUrl}`);
      expect(Math.abs(d - s.durationSec!)).toBeLessThan(0.5);
      for (const c of s.claims) expect(c.anchor.seconds!).toBeLessThan(d);
      for (const r of s.resources) expect(r.anchor.seconds!).toBeLessThan(d);
      expect(s.frameStats!.sampled).toBe(Math.ceil(d));
      expect(s.frameStats!.kept + s.frameStats!.skipped).toBe(s.frameStats!.sampled);
    });
  }
  it("showcases every relation type, an OCR fix, and each link status", () => {
    const types = new Set(ws.relations.map((r) => r.type));
    expect([...types].sort()).toEqual(["CONTRADICTS", "EXTENDS", "SUPPORTS"]);
    const links = ws.sources.flatMap((s) => s.resources).map((r) => r.link).filter(Boolean);
    expect(links.some((l) => l!.typoFix)).toBe(true);
    expect(new Set(links.map((l) => l!.status))).toEqual(new Set(["LIVE", "REDIRECTED", "UNREACHABLE"]));
  });
});
