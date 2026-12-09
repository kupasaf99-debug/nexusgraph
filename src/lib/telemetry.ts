import type { Telemetry, UsageSample } from "./types";

/** USD per million tokens. Override in one place if pricing changes. */
const PRICES: { match: RegExp; input: number; output: number }[] = [
  { match: /haiku/, input: 1, output: 5 },
  { match: /opus/, input: 5, output: 25 },
  { match: /sonnet|.*/, input: 3, output: 15 },
];
const CACHE_READ_MULT = 0.1;
const CACHE_WRITE_MULT = 1.25;

function price(model: string) {
  return PRICES.find((p) => p.match.test(model))!;
}

export function sampleCost(s: UsageSample): number {
  const p = price(s.model);
  return (
    (s.inputTokens * p.input +
      s.cacheReadTokens * p.input * CACHE_READ_MULT +
      s.cacheWriteTokens * p.input * CACHE_WRITE_MULT +
      s.outputTokens * p.output) /
    1_000_000
  );
}

/** What the cached reads would have cost as normal input, minus what they did cost. */
export function cacheSavings(s: UsageSample): number {
  const p = price(s.model);
  return (s.cacheReadTokens * p.input * (1 - CACHE_READ_MULT)) / 1_000_000;
}

export function summarize(t: Telemetry) {
  const totals = t.samples.reduce(
    (acc, s) => {
      acc.input += s.inputTokens;
      acc.output += s.outputTokens;
      acc.cacheRead += s.cacheReadTokens;
      acc.cacheWrite += s.cacheWriteTokens;
      acc.cost += sampleCost(s);
      acc.saved += cacheSavings(s);
      return acc;
    },
    { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0, saved: 0 },
  );
  const promptTokens = totals.input + totals.cacheRead + totals.cacheWrite;
  return {
    ...totals,
    total: promptTokens + totals.output,
    cacheHitRate: promptTokens ? totals.cacheRead / promptTokens : 0,
    framesSkipped: t.framesSampled - t.framesKept,
    calls: t.samples.length,
  };
}
