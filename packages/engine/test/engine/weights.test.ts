import { describe, expect, it } from "vitest";
import weightsJson from "../../lexicon/weights.json" with { type: "json" };
import { WeightsSchema } from "../../src/config/weights-schema.ts";

type Json = Record<string, unknown>;

function edit(change: (draft: Json) => void): unknown {
  const draft = JSON.parse(JSON.stringify(weightsJson)) as Json;
  change(draft);
  return draft;
}

function floors(draft: Json): Json {
  return draft["floors"] as Json;
}

function combos(draft: Json): Json[] {
  return draft["combinations"] as Json[];
}

describe("bundled weights.json", () => {
  it("parses", () => {
    expect(WeightsSchema.safeParse(weightsJson).success).toBe(true);
  });

  it("starts at the requirement values", () => {
    const w = WeightsSchema.parse(weightsJson);
    expect(w.floors.CREDENTIAL_REQUEST).toBe(70);
    expect(w.floors.REMOTE_ACCESS).toBe(70);
    expect(w.floors.ISOLATION_DEMAND).toBe(50);
    expect(w.base.ISOLATION_DEMAND).toBe(20);
    expect(w.base.PAYMENT_DEMAND).toBe(30);
    expect(w.legitDiscount).toBe(20);
    expect(w.lexiconConfidence).toBe(0.8);
    expect(w.explanationMaxItems).toBe(3);
    const ap = w.combinations.find((c) => c.id === "authority_payment");
    expect(ap).toEqual({
      id: "authority_payment",
      types: ["AUTHORITY_CLAIM", "PAYMENT_DEMAND"],
      bonus: 20,
      floor: 85,
    });
  });
});

describe("WeightsSchema rejects values below the hard rules (R2.3)", () => {
  it("credential floor 69", () => {
    expect(WeightsSchema.safeParse(edit((d) => (floors(d)["CREDENTIAL_REQUEST"] = 69))).success).toBe(false);
  });

  it("remote access floor 69", () => {
    expect(WeightsSchema.safeParse(edit((d) => (floors(d)["REMOTE_ACCESS"] = 69))).success).toBe(false);
  });

  it("isolation floor 49", () => {
    expect(WeightsSchema.safeParse(edit((d) => (floors(d)["ISOLATION_DEMAND"] = 49))).success).toBe(false);
  });

  it("authority_payment floor 84", () => {
    const bad = edit((d) => (combos(d)[0] as Json)["floor"] = 84);
    expect(WeightsSchema.safeParse(bad).success).toBe(false);
  });

  it("authority_payment missing", () => {
    expect(WeightsSchema.safeParse(edit((d) => (d["combinations"] = []))).success).toBe(false);
  });

  it("authority_payment with the wrong types", () => {
    const bad = edit((d) => (combos(d)[0] as Json)["types"] = ["AUTHORITY_CLAIM", "ACCUSATION"]);
    expect(WeightsSchema.safeParse(bad).success).toBe(false);
  });

  it("cut-in stage threshold 3 to 4", () => {
    const bad = edit((d) => ((d["thresholds"] as Json)["cutIn"] = { stage: 4, risk: 50 }));
    expect(WeightsSchema.safeParse(bad).success).toBe(false);
  });

  it("cut-in risk threshold moved", () => {
    const bad = edit((d) => ((d["thresholds"] as Json)["cutIn"] = { stage: 3, risk: 40 }));
    expect(WeightsSchema.safeParse(bad).success).toBe(false);
  });

  it("keen threshold moved", () => {
    const bad = edit((d) => ((d["thresholds"] as Json)["keen"] = { stage: 5, risk: 60 }));
    expect(WeightsSchema.safeParse(bad).success).toBe(false);
  });

  it("llmMinConfidence 0.5", () => {
    expect(WeightsSchema.safeParse(edit((d) => (d["llmMinConfidence"] = 0.5))).success).toBe(false);
  });
});

describe("WeightsSchema structure", () => {
  it("rejects a negative base weight", () => {
    const bad = edit((d) => ((d["base"] as Json)["ACCUSATION"] = -1));
    expect(WeightsSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects a missing base weight", () => {
    const bad = edit((d) => delete (d["base"] as Json)["ACCUSATION"]);
    expect(WeightsSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects a base weight for LEGIT_MARKER", () => {
    const bad = edit((d) => ((d["base"] as Json)["LEGIT_MARKER"] = 5));
    expect(WeightsSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects an unknown top-level field", () => {
    expect(WeightsSchema.safeParse(edit((d) => (d["extra"] = 1))).success).toBe(false);
  });

  it("rejects explanationMaxItems outside 1 to 3", () => {
    expect(WeightsSchema.safeParse(edit((d) => (d["explanationMaxItems"] = 0))).success).toBe(false);
    expect(WeightsSchema.safeParse(edit((d) => (d["explanationMaxItems"] = 4))).success).toBe(false);
  });

  it("rejects lexiconConfidence 0 and above 1", () => {
    expect(WeightsSchema.safeParse(edit((d) => (d["lexiconConfidence"] = 0))).success).toBe(false);
    expect(WeightsSchema.safeParse(edit((d) => (d["lexiconConfidence"] = 1.1))).success).toBe(false);
  });

  it("rejects a duplicate combination id", () => {
    const bad = edit((d) => combos(d).push({ ...(combos(d)[0] as Json) }));
    expect(WeightsSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects a floor key that is not a scam type", () => {
    expect(WeightsSchema.safeParse(edit((d) => (floors(d)["LEGIT_MARKER"] = 10))).success).toBe(false);
  });
});
