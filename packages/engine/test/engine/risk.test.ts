import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ENGINE_CONFIG } from "../../src/config/load.ts";
import { WeightsSchema, type Weights } from "../../src/config/weights-schema.ts";
import { fuseAll } from "../../src/fusion.ts";
import { computeRisk } from "../../src/risk.ts";
import type { Signal, SignalType } from "../../src/signals.ts";
import { weights } from "./arbitraries.ts";

const w = ENGINE_CONFIG.weights;

function sig(type: SignalType, confidence = 0.8): Signal {
  return { type, confidence, source: "lexicon", evidence: type, utteranceId: "u1" };
}

function risk(signals: readonly Signal[], weights: Weights = w): number {
  return computeRisk(fuseAll(signals), weights);
}

function withWeights(change: (draft: Record<string, unknown>) => void): Weights {
  const draft = JSON.parse(JSON.stringify(w)) as Record<string, unknown>;
  change(draft);
  return draft as unknown as Weights;
}

describe("computeRisk: the sum (R5.1)", () => {
  it("is 0 for no signals", () => {
    expect(risk([])).toBe(0);
  });

  it("sums base weight times confidence over present scam types", () => {
    // 15 x 0.8 + 15 x 0.8 = 24
    expect(risk([sig("AUTHORITY_CLAIM"), sig("ACCUSATION")])).toBe(24);
    // 15 x 1 + 15 x 0.5 = 22.5, which rounds half up to 23
    expect(risk([sig("AUTHORITY_CLAIM", 1), sig("ACCUSATION", 0.5)])).toBe(23);
  });

  it("counts a type once however many signals of it were fused", () => {
    expect(risk([sig("ACCUSATION"), sig("ACCUSATION", 0.4)])).toBe(12);
  });

  it("adds the bonus of a combination only when every type is present", () => {
    const base = withWeights((d) => {
      (d["combinations"] as Record<string, unknown>[])[0]!["floor"] = 85;
      (d["combinations"] as Record<string, unknown>[]).push({
        id: "authority_isolation",
        types: ["AUTHORITY_CLAIM", "ISOLATION_DEMAND"],
        bonus: 7,
        floor: 0,
      });
      (d["floors"] as Record<string, unknown>)["ISOLATION_DEMAND"] = 50;
    });
    // ISOLATION floors at 50; use URGENCY + AUTHORITY to see the plain sum instead.
    expect(risk([sig("AUTHORITY_CLAIM", 1), sig("URGENCY_THREAT", 1)], base)).toBe(30);
    // Authority 15 + isolation 20 + bonus 7 = 42, below the isolation floor of 50.
    expect(risk([sig("AUTHORITY_CLAIM", 1), sig("ISOLATION_DEMAND", 1)], base)).toBe(50);
    const high = withWeights((d) => {
      (d["combinations"] as Record<string, unknown>[]).push({
        id: "authority_isolation",
        types: ["AUTHORITY_CLAIM", "ISOLATION_DEMAND"],
        bonus: 40,
        floor: 0,
      });
    });
    expect(risk([sig("AUTHORITY_CLAIM", 1), sig("ISOLATION_DEMAND", 1)], high)).toBe(75);
    expect(risk([sig("ISOLATION_DEMAND", 1)], high)).toBe(50);
  });

  it("ignores LEGIT_MARKER in the sum", () => {
    expect(risk([sig("LEGIT_MARKER", 1)])).toBe(0);
  });
});

describe("computeRisk: the hard-rule floors (R5.3)", () => {
  it("puts CREDENTIAL_REQUEST alone at or above 70, even at confidence 0.1", () => {
    expect(risk([sig("CREDENTIAL_REQUEST", 0.1)])).toBeGreaterThanOrEqual(70);
    expect(risk([sig("CREDENTIAL_REQUEST", 0.8)])).toBeGreaterThanOrEqual(70);
  });

  it("puts REMOTE_ACCESS alone at or above 70", () => {
    expect(risk([sig("REMOTE_ACCESS", 0.1)])).toBeGreaterThanOrEqual(70);
  });

  it("puts ISOLATION_DEMAND alone at or above 50", () => {
    expect(risk([sig("ISOLATION_DEMAND", 0.1)])).toBeGreaterThanOrEqual(50);
    expect(risk([sig("ISOLATION_DEMAND", 0.8)])).toBeGreaterThanOrEqual(50);
  });

  it("puts AUTHORITY_CLAIM with PAYMENT_DEMAND at or above 85, at confidence 0.1", () => {
    expect(risk([sig("AUTHORITY_CLAIM", 0.1), sig("PAYMENT_DEMAND", 0.1)])).toBeGreaterThanOrEqual(85);
  });

  it("does not apply the combination floor when one type is missing", () => {
    expect(risk([sig("PAYMENT_DEMAND", 0.1)])).toBeLessThan(85);
  });

  it("applies a floor set for an optional type", () => {
    const floored = withWeights((d) => ((d["floors"] as Record<string, unknown>)["URGENCY_THREAT"] = 60));
    expect(risk([sig("URGENCY_THREAT", 0.1)], floored)).toBe(60);
  });
});

describe("computeRisk: the LEGIT discount (R5.2)", () => {
  const scam = [
    sig("AUTHORITY_CLAIM", 1),
    sig("ACCUSATION", 1),
    sig("URGENCY_THREAT", 1),
    sig("EMOTIONAL_LEVER", 1),
    sig("PROMISE_OF_GAIN", 1),
  ];

  it("subtracts legitDiscount times its confidence when no stage-5 type is present", () => {
    expect(risk(scam)).toBe(75);
    expect(risk([...scam, sig("LEGIT_MARKER", 1)])).toBe(55);
    expect(risk([...scam, sig("LEGIT_MARKER", 0.5)])).toBe(65);
  });

  it("never goes below 0", () => {
    expect(risk([sig("ACCUSATION", 0.1), sig("LEGIT_MARKER", 1)])).toBe(0);
  });

  it("ignores the discount when a stage-5 type is present", () => {
    expect(risk([sig("PAYMENT_DEMAND", 1)])).toBe(30);
    expect(risk([sig("PAYMENT_DEMAND", 1), sig("LEGIT_MARKER", 1)])).toBe(30);
    expect(risk([sig("CREDENTIAL_REQUEST", 1), sig("LEGIT_MARKER", 1)])).toBeGreaterThanOrEqual(70);
  });

  it("does not lower a floor", () => {
    expect(risk([sig("ISOLATION_DEMAND", 0.8), sig("LEGIT_MARKER", 1)])).toBeGreaterThanOrEqual(50);
  });
});

describe("computeRisk: rounding and range (R5.4)", () => {
  it("rounds half up", () => {
    expect(risk([sig("AUTHORITY_CLAIM", 0.5)])).toBe(8); // 7.5
    expect(risk([sig("AUTHORITY_CLAIM", 0.49)])).toBe(7); // 7.35
    expect(risk([sig("AUTHORITY_CLAIM", 0.3), sig("ACCUSATION", 0.3)])).toBe(9); // 9
  });

  it("clamps at 100", () => {
    const loud = withWeights((d) => {
      for (const key of Object.keys(d["base"] as object)) (d["base"] as Record<string, number>)[key] = 100;
    });
    expect(risk([sig("AUTHORITY_CLAIM", 1), sig("ACCUSATION", 1), sig("URGENCY_THREAT", 1)], loud)).toBe(100);
  });

  it("returns an integer", () => {
    expect(Number.isInteger(risk([sig("AUTHORITY_CLAIM", 0.123), sig("ACCUSATION", 0.777)]))).toBe(true);
  });
});

describe("the weights generator", () => {
  it("only produces schema-valid weights at or above the floors", () => {
    fc.assert(
      fc.property(weights, (generated) => {
        expect(WeightsSchema.safeParse(generated).success).toBe(true);
        expect(generated.floors.CREDENTIAL_REQUEST).toBeGreaterThanOrEqual(70);
        expect(generated.floors.ISOLATION_DEMAND).toBeGreaterThanOrEqual(50);
      }),
      { numRuns: 200 },
    );
  });
});
