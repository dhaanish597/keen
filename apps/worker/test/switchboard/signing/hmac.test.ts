import { describe, expect, it } from "vitest";
import { constantTimeEqual, macOf, verifyMac } from "../../../src/signing/hmac.ts";
import { ID_ALPHABET, randomId } from "../../../src/signing/ids.ts";
import { forAll } from "../helpers/prop.ts";
const KEY = "unit-test-key-0000000000000000000";
describe("constantTimeEqual (R2.1)", () => {
  it("is true for equal strings and false for unequal ones of equal length", async () => {
    expect(await constantTimeEqual("abc", "abc")).toBe(true);
    expect(await constantTimeEqual("abc", "abd")).toBe(false);
    expect(await constantTimeEqual("", "")).toBe(true);
  });
  it("is false for different lengths, prefixes and extensions", async () => {
    expect(await constantTimeEqual("abc", "abcd")).toBe(false);
    expect(await constantTimeEqual("abcd", "abc")).toBe(false);
    expect(await constantTimeEqual("", "a")).toBe(false);
  });
  it("agrees with === on generated strings, including non-ASCII", async () => {
    await forAll(
      "constantTimeEqual === ===",
      (rng) => {
        const chars = ["a", "b", "é", "अ", "௧", "-", " "];
        const make = (): string => Array.from({ length: rng.int(0, 6) }, () => rng.pick(chars)).join("");
        const a = make();
        return [a, rng.bool() ? a : make()] as const;
      },
      async ([a, b]) => expect(await constantTimeEqual(a, b)).toBe(a === b),
    );
  });
});
describe("macOf and verifyMac", () => {
  it("round-trips and rejects another message, key or MAC", async () => {
    const mac = await macOf(KEY, "message");
    expect(mac).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(await verifyMac(KEY, "message", mac)).toBe(true);
    expect(await verifyMac(KEY, "message2", mac)).toBe(false);
    expect(await verifyMac("other-key", "message", mac)).toBe(false);
    expect(await verifyMac(KEY, "message", mac.slice(0, 42))).toBe(false);
  });
  it("truncates when asked, and verifies the same length", async () => {
    const mac = await macOf(KEY, "m", 22);
    expect(mac).toHaveLength(22);
    expect(await verifyMac(KEY, "m", mac, 22)).toBe(true);
    expect(await verifyMac(KEY, "m", mac)).toBe(false);
    expect(await verifyMac(KEY, "m", mac.slice(0, 1), 22)).toBe(false);
  });
});
describe("randomId (R12.1)", () => {
  it("has the requested length and only [A-Za-z0-9_-]", () => {
    for (const length of [1, 10, 12, 16, 64]) {
      expect(randomId(length)).toMatch(new RegExp(`^[A-Za-z0-9_-]{${length}}$`));
    }
    expect(ID_ALPHABET).toHaveLength(64);
  });
  it("does not repeat across many draws", () => {
    const seen = new Set(Array.from({ length: 2000 }, () => randomId(16)));
    expect(seen.size).toBe(2000);
  });
});
