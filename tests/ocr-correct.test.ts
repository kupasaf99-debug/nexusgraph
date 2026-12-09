import { describe, expect, it } from "vitest";
import { correctUrl, normaliseUrlCandidate, ocrDistance } from "@/lib/agents/ocr-correct";

describe("OCR URL repair", () => {
  it("fixes githuh.com -> github.com and keeps the path", () => {
    const r = correctUrl("githuh.com/tokio-rs/mini-redis");
    expect(r?.url).toBe("https://github.com/tokio-rs/mini-redis");
    expect(r?.fix).toEqual({ from: "githuh.com", to: "github.com" });
  });
  it("leaves known domains alone", () => {
    expect(correctUrl("https://docs.rs/tokio")?.fix).toBeUndefined();
  });
  it("does not snap unrelated domains", () => {
    expect(correctUrl("https://example.org/x")?.url).toBe("https://example.org/x");
    expect(correctUrl("https://example.org/x")?.fix).toBeUndefined();
  });
  it("repairs broken schemes and trailing punctuation", () => {
    expect(normaliseUrlCandidate("https;//crates.io/crates/tokio).")).toBe("https://crates.io/crates/tokio");
    expect(normaliseUrlCandidate("hxxps://github.com/a/b")).toBe("https://github.com/a/b");
  });
  it("rejects non-URLs", () => {
    expect(correctUrl("cargo add tokio")).toBeNull();
  });
  it("weights confusable glyphs lower", () => {
    expect(ocrDistance("githuh", "github")).toBe(0.5);
    expect(ocrDistance("gitxub", "github")).toBe(1);
  });
});
