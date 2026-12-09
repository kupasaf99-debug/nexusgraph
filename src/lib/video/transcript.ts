/**
 * Accepts transcripts as WebVTT, SRT, or plain "MM:SS text" lines and returns
 * timestamp-aligned segments. Pure and unit-tested.
 */
import type { TranscriptSegment } from "../types";
import { parseTimestamp } from "../format";

const CUE_TIME = /(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}/g;

function cueSeconds(s: string): number {
  return parseTimestamp(s.replace(",", ".")) ?? 0;
}

export function parseTranscript(input: string): TranscriptSegment[] {
  const text = input.replace(/\r/g, "").trim();
  if (!text) return [];
  const segments: TranscriptSegment[] = [];

  if (/-->/.test(text)) {
    for (const block of text.split(/\n{2,}/)) {
      const lines = block.split("\n");
      const timeIdx = lines.findIndex((l) => l.includes("-->"));
      if (timeIdx < 0) continue;
      const times = lines[timeIdx].match(CUE_TIME);
      if (!times || times.length < 2) continue;
      const body = lines.slice(timeIdx + 1).join(" ").replace(/<[^>]+>/g, "").trim();
      if (body) segments.push({ start: cueSeconds(times[0]), end: cueSeconds(times[1]), text: body });
    }
  } else {
    const re = /^\[?((?:\d{1,2}:)?\d{1,2}:\d{2})\]?\s*[-–—:]?\s*(.+)$/;
    for (const line of text.split("\n")) {
      const m = line.trim().match(re);
      if (m) segments.push({ start: parseTimestamp(m[1]) ?? 0, end: 0, text: m[2].trim() });
      else if (segments.length && line.trim()) segments[segments.length - 1].text += ` ${line.trim()}`;
    }
    for (let i = 0; i < segments.length; i++) {
      segments[i].end = segments[i + 1]?.start ?? segments[i].start + 5;
    }
  }
  return segments;
}
