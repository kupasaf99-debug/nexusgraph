import { describe, expect, it } from "vitest";
import { assertPublicUrl, isBlockedIp } from "@/lib/agents/ssrf";

describe("SSRF guard", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "64:ff9b::a00:1"])(
    "blocks %s",
    (ip) => expect(isBlockedIp(ip)).toBe(true),
  );
  it.each(["140.82.112.3", "1.1.1.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"])("allows %s", (ip) => expect(isBlockedIp(ip)).toBe(false));
  it("rejects non-http schemes, credentials, odd ports and local names", () => {
    expect(() => assertPublicUrl("file:///etc/passwd")).toThrow();
    expect(() => assertPublicUrl("http://user:pw@example.com")).toThrow();
    expect(() => assertPublicUrl("http://example.com:6379")).toThrow();
    expect(() => assertPublicUrl("http://localhost/admin")).toThrow();
    expect(() => assertPublicUrl("http://[::1]/")).toThrow();
    expect(() => assertPublicUrl("http://169.254.169.254/latest/meta-data")).toThrow();
  });
  it("accepts ordinary public URLs", () => {
    expect(assertPublicUrl("https://github.com/tokio-rs/tokio").hostname).toBe("github.com");
  });
});

describe("SSRF guard: encoded IPv4 forms", () => {
  it.each(["http://2130706433/", "http://0x7f.0.0.1/", "http://0177.0.0.1/", "http://127.1/", "http://[::ffff:7f00:1]/"])("blocks %s after URL normalisation", (u) => {
    expect(() => assertPublicUrl(u)).toThrow();
  });
});
