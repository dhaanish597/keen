import { describe, expect, it } from "vitest";
import { groundSignals } from "../../src/grounding.ts";
import type { Signal, Utterance } from "../../src/signals.ts";

const window: readonly Utterance[] = [
  { id: "u1", t: 0, text: "hello this is the cyber crime branch" },
  { id: "u2", t: 5, text: "if a < b then do not tell anyone" },
  { id: "u3", t: 9, text: "the symbol &lt; is literal here" },
];

function candidate(over: Partial<Signal> = {}): Signal {
  return {
    type: "AUTHORITY_CLAIM",
    confidence: 0.9,
    source: "llm",
    evidence: "cyber crime branch",
    utteranceId: "u1",
    ...over,
  };
}

describe("groundSignals (R4.1, R4.4)", () => {
  it("keeps an llm candidate whose evidence is a substring of its utterance", () => {
    expect(groundSignals([candidate()], window)).toEqual([candidate()]);
  });

  it("drops a candidate with an unknown utterance id", () => {
    expect(groundSignals([candidate({ utteranceId: "zzz" })], window)).toEqual([]);
  });

  it("drops a candidate whose evidence is in another utterance", () => {
    expect(groundSignals([candidate({ utteranceId: "u2" })], window)).toEqual([]);
  });

  it("drops a candidate whose evidence is not a substring", () => {
    expect(groundSignals([candidate({ evidence: "cyber crime branches" })], window)).toEqual([]);
    expect(groundSignals([candidate({ evidence: "Cyber Crime Branch" })], window)).toEqual([]);
  });

  it("drops evidence that quotes an escaped '&lt;' when the text has a plain '<'", () => {
    const escaped = candidate({ type: "ISOLATION_DEMAND", utteranceId: "u2", evidence: "if a &lt; b" });
    expect(groundSignals([escaped], window)).toEqual([]);
    const plain = candidate({ type: "ISOLATION_DEMAND", utteranceId: "u2", evidence: "if a < b" });
    expect(groundSignals([plain], window)).toEqual([plain]);
  });

  it("keeps '&lt;' evidence only when the text really contains it", () => {
    const literal = candidate({ utteranceId: "u3", evidence: "the symbol &lt; is" });
    expect(groundSignals([literal], window)).toEqual([literal]);
  });

  it("drops every candidate with source lexicon", () => {
    expect(groundSignals([candidate({ source: "lexicon" })], window)).toEqual([]);
  });

  it("keeps the grounded ones from a mixed list, in order", () => {
    const a = candidate();
    const b = candidate({ type: "ISOLATION_DEMAND", utteranceId: "u2", evidence: "do not tell anyone" });
    const mixed = [candidate({ source: "lexicon" }), a, candidate({ utteranceId: "x" }), b];
    expect(groundSignals(mixed, window)).toEqual([a, b]);
  });

  it("returns nothing for an empty window or no candidates", () => {
    expect(groundSignals([candidate()], [])).toEqual([]);
    expect(groundSignals([], window)).toEqual([]);
  });

  it("does not mutate its inputs", () => {
    const input = [candidate()];
    const copy = JSON.stringify([input, window]);
    groundSignals(input, window);
    expect(JSON.stringify([input, window])).toBe(copy);
  });
});
