import { describe, expect, it } from "vitest";
import { SIGNAL_TYPES, SIGNAL_LIMITS, STAGE_OF, SignalSchema } from "../../src/signals.ts";

const valid = {
  type: "ISOLATION_DEMAND",
  confidence: 0.8,
  source: "lexicon",
  evidence: "do not tell anyone",
  utteranceId: "u1",
} as const;

describe("SIGNAL_TYPES", () => {
  it("is the closed enum of 11 types from engine-rules", () => {
    expect(SIGNAL_TYPES).toEqual([
      "AUTHORITY_CLAIM",
      "ACCUSATION",
      "ISOLATION_DEMAND",
      "URGENCY_THREAT",
      "VERIFICATION_PRETEXT",
      "CREDENTIAL_REQUEST",
      "REMOTE_ACCESS",
      "PAYMENT_DEMAND",
      "PROMISE_OF_GAIN",
      "EMOTIONAL_LEVER",
      "LEGIT_MARKER",
    ]);
  });
});

describe("SignalSchema", () => {
  it("accepts a valid signal", () => {
    expect(SignalSchema.parse(valid)).toEqual(valid);
  });

  it("accepts confidence at the bounds 0 and 1", () => {
    expect(SignalSchema.safeParse({ ...valid, confidence: 0 }).success).toBe(true);
    expect(SignalSchema.safeParse({ ...valid, confidence: 1 }).success).toBe(true);
  });

  it.each([-0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY, "0.5"])(
    "rejects confidence %s",
    (confidence) => {
      expect(SignalSchema.safeParse({ ...valid, confidence }).success).toBe(false);
    },
  );

  it("rejects empty evidence", () => {
    expect(SignalSchema.safeParse({ ...valid, evidence: "" }).success).toBe(false);
  });

  it("accepts 200-character evidence and rejects 201", () => {
    const max = SIGNAL_LIMITS.maxEvidence;
    expect(max).toBe(200);
    expect(SignalSchema.safeParse({ ...valid, evidence: "a".repeat(max) }).success).toBe(true);
    expect(SignalSchema.safeParse({ ...valid, evidence: "a".repeat(max + 1) }).success).toBe(false);
  });

  it("rejects an empty utterance id, an unknown source and an unknown type", () => {
    expect(SignalSchema.safeParse({ ...valid, utteranceId: "" }).success).toBe(false);
    expect(SignalSchema.safeParse({ ...valid, source: "human" }).success).toBe(false);
    expect(SignalSchema.safeParse({ ...valid, type: "OTHER" }).success).toBe(false);
  });
});

describe("STAGE_OF", () => {
  it("matches the engine-rules stage table", () => {
    expect(STAGE_OF).toEqual({
      AUTHORITY_CLAIM: 1,
      EMOTIONAL_LEVER: 1,
      PROMISE_OF_GAIN: 1,
      ACCUSATION: 2,
      VERIFICATION_PRETEXT: 2,
      ISOLATION_DEMAND: 3,
      URGENCY_THREAT: 4,
      CREDENTIAL_REQUEST: 5,
      REMOTE_ACCESS: 5,
      PAYMENT_DEMAND: 5,
      LEGIT_MARKER: 0,
    });
  });

  it("has an entry for every type", () => {
    expect(Object.keys(STAGE_OF).sort()).toEqual([...SIGNAL_TYPES].sort());
  });
});
