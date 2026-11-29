import { describe, expect, it } from "vitest";
import { ENGINE_CONFIG } from "../../src/config/load.ts";
import type { Weights } from "../../src/config/weights-schema.ts";
import { EXPLANATION_KEYS, explain } from "../../src/explain.ts";
import { fuseAll } from "../../src/fusion.ts";
import { SCAM_TYPES, type Signal, type SignalType } from "../../src/signals.ts";

const w = ENGINE_CONFIG.weights;

function sig(type: SignalType): Signal {
  return { type, confidence: 0.8, source: "lexicon", evidence: type, utteranceId: "u1" };
}

function keys(types: readonly SignalType[], weights: Weights = w): readonly string[] {
  return explain(fuseAll(types.map(sig)), weights);
}

function withWeights(change: (draft: Record<string, unknown>) => void): Weights {
  const draft = JSON.parse(JSON.stringify(w)) as Record<string, unknown>;
  change(draft);
  return draft as unknown as Weights;
}

describe("EXPLANATION_KEYS (R9.1)", () => {
  it("lists a key per combination, scam type, the legit key and the none key", () => {
    expect([...EXPLANATION_KEYS]).toEqual([
      "explain.combo.authority_payment",
      "explain.combo.authority_isolation",
      "explain.combo.isolation_extraction",
      ...SCAM_TYPES.map((t) => `explain.signal.${t.toLowerCase()}`),
      "explain.legit",
      "explain.none",
    ]);
  });
});

describe("explain (R9.2, R9.3)", () => {
  it("returns only explain.none when no type is present", () => {
    expect(explain({}, w)).toEqual(["explain.none"]);
  });

  it("lists a fully present combination first, then types by stage descending", () => {
    expect(keys(["AUTHORITY_CLAIM", "PAYMENT_DEMAND"])).toEqual([
      "explain.combo.authority_payment",
      "explain.signal.payment_demand",
      "explain.signal.authority_claim",
    ]);
  });

  it("does not list a combination with a type missing", () => {
    expect(keys(["PAYMENT_DEMAND"])).toEqual(["explain.signal.payment_demand"]);
  });

  it("orders scam types by stage descending, ties in signal-type order", () => {
    expect(keys(["AUTHORITY_CLAIM", "ACCUSATION", "ISOLATION_DEMAND", "URGENCY_THREAT"])).toEqual([
      "explain.signal.urgency_threat",
      "explain.signal.isolation_demand",
      "explain.signal.accusation",
    ]);
    expect(keys(["EMOTIONAL_LEVER", "AUTHORITY_CLAIM"])).toEqual([
      "explain.signal.authority_claim",
      "explain.signal.emotional_lever",
    ]);
    expect(keys(["VERIFICATION_PRETEXT", "ACCUSATION"])).toEqual([
      "explain.signal.accusation",
      "explain.signal.verification_pretext",
    ]);
  });

  it("lists combinations in the order of the weights file", () => {
    const weights = withWeights((d) => {
      (d["combinations"] as unknown[]).unshift({
        id: "authority_isolation",
        types: ["AUTHORITY_CLAIM", "ISOLATION_DEMAND"],
        bonus: 5,
        floor: 0,
      });
    });
    expect(keys(["AUTHORITY_CLAIM", "ISOLATION_DEMAND", "PAYMENT_DEMAND"], weights).slice(0, 2)).toEqual([
      "explain.combo.authority_isolation",
      "explain.combo.authority_payment",
    ]);
  });

  it("adds the legit key last when the discount applied", () => {
    expect(keys(["ACCUSATION", "LEGIT_MARKER"])).toEqual(["explain.signal.accusation", "explain.legit"]);
    expect(keys(["LEGIT_MARKER"])).toEqual(["explain.legit"]);
  });

  it("omits the legit key when a stage-5 type is present", () => {
    expect(keys(["PAYMENT_DEMAND", "LEGIT_MARKER"])).toEqual(["explain.signal.payment_demand"]);
  });

  it("caps the list at explanationMaxItems, dropping the legit key first", () => {
    expect(
      keys(["AUTHORITY_CLAIM", "ACCUSATION", "ISOLATION_DEMAND", "LEGIT_MARKER"]),
    ).toEqual(["explain.signal.isolation_demand", "explain.signal.accusation", "explain.signal.authority_claim"]);
    const one = withWeights((d) => (d["explanationMaxItems"] = 1));
    expect(keys(["AUTHORITY_CLAIM", "PAYMENT_DEMAND"], one)).toEqual(["explain.combo.authority_payment"]);
  });

  it("only returns known keys", () => {
    const all = keys([...SCAM_TYPES, "LEGIT_MARKER"]);
    for (const key of all) expect(EXPLANATION_KEYS as readonly string[]).toContain(key);
  });
});
