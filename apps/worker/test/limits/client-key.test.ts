import { describe, expect, it } from "vitest";
import { clientKey } from "../../src/limits/client-key.ts";
describe("clientKey", () => {
  it("R6.4 is 22 base64url characters", async () => {
    expect(await clientKey("203.0.113.9", "hmac-key")).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
  it("is deterministic and keyed", async () => {
    const a = await clientKey("203.0.113.9", "hmac-key");
    expect(await clientKey("203.0.113.9", "hmac-key")).toBe(a);
    expect(await clientKey("203.0.113.10", "hmac-key")).not.toBe(a);
    expect(await clientKey("203.0.113.9", "other-key")).not.toBe(a);
  });
  it("R6.4 does not contain the address", async () => {
    for (const ip of ["203.0.113.9", "2001:db8::1", "unknown"]) {
      const key = await clientKey(ip, "hmac-key");
      expect(key).not.toContain(ip);
    }
  });
  it("is not a plain SHA-256 of the address (a keyed MAC, D-note 4)", async () => {
    const plain = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("rate-ip:203.0.113.9")));
    const b64 = btoa(String.fromCharCode(...plain.slice(0, 16))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    expect(await clientKey("203.0.113.9", "hmac-key")).not.toBe(b64);
  });
  it("rejects an empty key instead of signing with nothing", async () => {
    await expect(clientKey("203.0.113.9", "")).rejects.toThrow();
  });
});
