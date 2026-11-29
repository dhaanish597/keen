import { describe, expect, it } from "vitest";
import { ENGINE_CONFIG } from "../../src/config/load.ts";
import { confirmSignals, groundSignals } from "../../src/grounding.ts";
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

describe("confirmSignals (R4.2, R4.3)", () => {
  const { weights } = ENGINE_CONFIG;

  function lexiconHit(type: Signal["type"], utteranceId = "u1"): Signal {
    return { type, confidence: weights.lexiconConfidence, source: "lexicon", evidence: "x", utteranceId };
  }

  it("keeps a candidate at exactly llmMinConfidence", () => {
    const c = candidate({ confidence: weights.llmMinConfidence });
    expect(confirmSignals([c], [], weights)).toEqual([c]);
  });

  it("drops a candidate at 0.59 on its own", () => {
    expect(confirmSignals([candidate({ confidence: 0.59 })], [], weights)).toEqual([]);
  });

  it("keeps a 0.59 candidate when the window has a lexicon hit of its type, with its own confidence", () => {
    const low = candidate({ confidence: 0.59 });
    expect(confirmSignals([low], [lexiconHit("AUTHORITY_CLAIM", "u2")], weights)).toEqual([low]);
  });

  it("drops a 0.59 candidate when the lexicon hit is another type", () => {
    const low = candidate({ confidence: 0.59 });
    expect(confirmSignals([low], [lexiconHit("PAYMENT_DEMAND")], weights)).toEqual([]);
  });

  it("keeps two low candidates of one type from different utterances", () => {
    const a = candidate({ confidence: 0.55 });
    const b = candidate({ confidence: 0.5, utteranceId: "u2", evidence: "do not tell anyone" });
    expect(confirmSignals([a, b], [], weights)).toEqual([a, b]);
  });

  it("keeps a low candidate that a high candidate of another utterance confirms", () => {
    const low = candidate({ confidence: 0.3 });
    const high = candidate({ confidence: 0.9, utteranceId: "u2" });
    expect(confirmSignals([low, high], [], weights)).toEqual([low, high]);
  });

  it("drops a low candidate whose second candidate is from the same utterance", () => {
    const a = candidate({ confidence: 0.55 });
    const b = candidate({ confidence: 0.5, evidence: "crime" });
    expect(confirmSignals([a, b], [], weights)).toEqual([]);
  });

  it("does not let a candidate of another type confirm", () => {
    const a = candidate({ confidence: 0.55 });
    const b = candidate({ type: "ACCUSATION", confidence: 0.9, utteranceId: "u2" });
    expect(confirmSignals([a, b], [], weights)).toEqual([b]);
  });

  it("returns nothing for no candidates and does not mutate inputs", () => {
    expect(confirmSignals([], [lexiconHit("ACCUSATION")], weights)).toEqual([]);
    const input = [candidate({ confidence: 0.3 })];
    const copy = JSON.stringify(input);
    confirmSignals(input, [], weights);
    expect(JSON.stringify(input)).toBe(copy);
  });
});
