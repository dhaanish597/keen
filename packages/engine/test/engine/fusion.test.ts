import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { compareSignals, fuse, fuseAll, type Fused } from "../../src/fusion.ts";
import { parseSignals, type Signal } from "../../src/signals.ts";
import { fusedSet, signalList } from "./arbitraries.ts";

function sig(over: Partial<Signal> = {}): Signal {
  return {
    type: "ACCUSATION",
    confidence: 0.8,
    source: "lexicon",
    evidence: "e",
    utteranceId: "u1",
    ...over,
  };
}

describe("compareSignals: the total order of 6.2", () => {
  it("orders by confidence first", () => {
    expect(compareSignals(sig({ confidence: 0.9, source: "llm" }), sig({ confidence: 0.8 }))).toBe(1);
    expect(compareSignals(sig({ confidence: 0.1 }), sig({ confidence: 0.2 }))).toBe(-1);
  });

  it("then by source, lexicon above llm", () => {
    expect(compareSignals(sig({ source: "lexicon" }), sig({ source: "llm" }))).toBe(1);
    expect(compareSignals(sig({ source: "llm" }), sig({ source: "lexicon" }))).toBe(-1);
  });

  it("then by utterance id", () => {
    expect(compareSignals(sig({ utteranceId: "u2" }), sig({ utteranceId: "u1" }))).toBe(1);
    expect(compareSignals(sig({ utteranceId: "a" }), sig({ utteranceId: "b" }))).toBe(-1);
  });

  it("then by evidence", () => {
    expect(compareSignals(sig({ evidence: "b" }), sig({ evidence: "a" }))).toBe(1);
    expect(compareSignals(sig({ evidence: "a" }), sig({ evidence: "b" }))).toBe(-1);
  });

  it("returns 0 only for identical fields", () => {
    expect(compareSignals(sig(), sig())).toBe(0);
  });

  it("compares strings by UTF-16 code unit, not by locale or code point", () => {
    const pair = "\u{1F600}"; // code units D83D DE00
    const high = "\uFF5E";
    expect(compareSignals(sig({ utteranceId: pair }), sig({ utteranceId: high }))).toBe(-1);
    expect(compareSignals(sig({ evidence: "Z" }), sig({ evidence: "a" }))).toBe(-1);
  });

  it("orders -0 below +0 so the order stays total", () => {
    expect(compareSignals(sig({ confidence: -0 }), sig({ confidence: 0 }))).toBe(-1);
    expect(compareSignals(sig({ confidence: 0 }), sig({ confidence: -0 }))).toBe(1);
  });
});

describe("fuse and fuseAll (R6.1, R6.2)", () => {
  it("keeps the greatest signal per type", () => {
    const low = sig({ confidence: 0.3 });
    const high = sig({ confidence: 0.7, source: "llm" });
    expect(fuseAll([low, high])).toEqual({ ACCUSATION: high });
    expect(fuseAll([high, low])).toEqual({ ACCUSATION: high });
  });

  it("resolves a tie on confidence by source, then id, then evidence", () => {
    const llm = sig({ source: "llm", utteranceId: "z", evidence: "z" });
    const lex = sig({ source: "lexicon", utteranceId: "a", evidence: "a" });
    expect(fuseAll([llm, lex]).ACCUSATION).toBe(lex);
    const first = sig({ utteranceId: "a", evidence: "z" });
    const second = sig({ utteranceId: "b", evidence: "a" });
    expect(fuseAll([first, second]).ACCUSATION).toBe(second);
    const x = sig({ evidence: "a" });
    const y = sig({ evidence: "b" });
    expect(fuseAll([y, x]).ACCUSATION).toBe(y);
    expect(fuseAll([x, y]).ACCUSATION).toBe(y);
  });

  it("holds one entry per type present", () => {
    const fused = fuseAll([sig(), sig({ type: "PAYMENT_DEMAND" }), sig({ type: "ACCUSATION", confidence: 0.1 })]);
    expect(Object.keys(fused)).toEqual(["ACCUSATION", "PAYMENT_DEMAND"]);
  });

  it("always lists keys in SIGNAL_TYPES order", () => {
    const a: Fused = { LEGIT_MARKER: sig({ type: "LEGIT_MARKER" }) };
    const b: Fused = { PAYMENT_DEMAND: sig({ type: "PAYMENT_DEMAND" }), AUTHORITY_CLAIM: sig({ type: "AUTHORITY_CLAIM" }) };
    const expected = ["AUTHORITY_CLAIM", "PAYMENT_DEMAND", "LEGIT_MARKER"];
    expect(Object.keys(fuse(a, b))).toEqual(expected);
    expect(Object.keys(fuse(b, a))).toEqual(expected);
  });

  it("fuses the empty set to itself", () => {
    expect(fuse({}, {})).toEqual({});
    expect(fuseAll([])).toEqual({});
    const a: Fused = { ACCUSATION: sig() };
    expect(fuse(a, {})).toEqual(a);
    expect(fuse({}, a)).toEqual(a);
  });

  it("does not mutate its arguments", () => {
    const a: Fused = { ACCUSATION: sig({ confidence: 0.1 }) };
    const b: Fused = { ACCUSATION: sig({ confidence: 0.9 }) };
    const copy = JSON.stringify([a, b]);
    const out = fuse(a, b);
    expect(JSON.stringify([a, b])).toBe(copy);
    expect(out).not.toBe(a);
    expect(out).not.toBe(b);
  });
});

describe("generators", () => {
  it("produce schema-valid signals", () => {
    fc.assert(
      fc.property(signalList, (signals) => {
        expect(parseSignals(signals).dropped).toBe(0);
      }),
      { numRuns: 200 },
    );
  });

  it("produce fused sets whose keys match their signal types", () => {
    fc.assert(
      fc.property(fusedSet, (fused) => {
        for (const [type, signal] of Object.entries(fused)) expect(signal?.type).toBe(type);
      }),
      { numRuns: 200 },
    );
  });
});
