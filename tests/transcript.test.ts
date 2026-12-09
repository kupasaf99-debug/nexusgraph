import { describe, expect, it } from "vitest";
import { formatTimestamp, parseTimestamp } from "@/lib/format";
import { parseTranscript } from "@/lib/video/transcript";

describe("timestamps", () => {
  it("round-trips MM:SS and H:MM:SS", () => {
    expect(formatTimestamp(65)).toBe("01:05");
    expect(formatTimestamp(3725)).toBe("1:02:05");
    expect(parseTimestamp("01:05")).toBe(65);
    expect(parseTimestamp("1:02:05")).toBe(3725);
    expect(parseTimestamp("nope")).toBeNull();
  });
});

describe("parseTranscript", () => {
  it("parses WebVTT", () => {
    const vtt = "WEBVTT\n\n00:00:01.000 --> 00:00:04.500\nHello <b>world</b>\n\n00:01:05.000 --> 00:01:09.000\nwork-stealing wins";
    expect(parseTranscript(vtt)).toEqual([
      { start: 1, end: 4.5, text: "Hello world" },
      { start: 65, end: 69, text: "work-stealing wins" },
    ]);
  });
  it("parses SRT", () => {
    const srt = "1\n00:00:02,000 --> 00:00:03,000\nFirst line\n\n2\n00:00:10,000 --> 00:00:12,000\nSecond";
    expect(parseTranscript(srt).map((s) => s.start)).toEqual([2, 10]);
  });
  it("parses plain MM:SS lines with continuation", () => {
    const segs = parseTranscript("00:05 Intro\ncontinues here\n[01:12] - Claim");
    expect(segs).toEqual([
      { start: 5, end: 72, text: "Intro continues here" },
      { start: 72, end: 77, text: "Claim" },
    ]);
  });
});
