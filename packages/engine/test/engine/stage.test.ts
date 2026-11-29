import { describe, expect, it } from "vitest";
import { fuseAll } from "../../src/fusion.ts";
import { candidateStage, nextStage } from "../../src/stage.ts";
import type { Signal, SignalType, Stage } from "../../src/signals.ts";

function sig(type: SignalType): Signal {
  return { type, confidence: 0.8, source: "lexicon", evidence: type, utteranceId: "u1" };
}

function stageOf(...types: SignalType[]): Stage {
  return candidateStage(fuseAll(types.map(sig)));
}

describe("candidateStage (R7.1)", () => {
  it.each<[SignalType, Stage]>([
    ["AUTHORITY_CLAIM", 1],
    ["EMOTIONAL_LEVER", 1],
    ["PROMISE_OF_GAIN", 1],
    ["ACCUSATION", 2],
    ["VERIFICATION_PRETEXT", 2],
    ["ISOLATION_DEMAND", 3],
    ["URGENCY_THREAT", 4],
    ["CREDENTIAL_REQUEST", 5],
    ["REMOTE_ACCESS", 5],
    ["PAYMENT_DEMAND", 5],
  ])("%s alone gives stage %i", (type, stage) => {
    expect(stageOf(type)).toBe(stage);
  });

  it("is 0 for no signals", () => {
    expect(candidateStage({})).toBe(0);
  });

  it("is 0 for LEGIT_MARKER only", () => {
    expect(stageOf("LEGIT_MARKER")).toBe(0);
  });

  it("takes the highest stage of any present type", () => {
    expect(stageOf("AUTHORITY_CLAIM", "ISOLATION_DEMAND", "ACCUSATION")).toBe(3);
    expect(stageOf("URGENCY_THREAT", "AUTHORITY_CLAIM")).toBe(4);
    expect(stageOf("LEGIT_MARKER", "ACCUSATION")).toBe(2);
    expect(stageOf("AUTHORITY_CLAIM", "PAYMENT_DEMAND")).toBe(5);
  });
});

describe("nextStage (R7.2, R7.3)", () => {
  it("never goes below the previous stage", () => {
    expect(nextStage(4, fuseAll([sig("ACCUSATION")]))).toBe(4);
    expect(nextStage(3, {})).toBe(3);
  });

  it("rises to the candidate stage", () => {
    expect(nextStage(1, fuseAll([sig("ISOLATION_DEMAND")]))).toBe(3);
    expect(nextStage(0, fuseAll([sig("PAYMENT_DEMAND")]))).toBe(5);
  });

  it("keeps stage 5 whatever the fused set", () => {
    expect(nextStage(5, {})).toBe(5);
    expect(nextStage(5, fuseAll([sig("LEGIT_MARKER")]))).toBe(5);
    expect(nextStage(5, fuseAll([sig("ACCUSATION")]))).toBe(5);
  });

  it("stays 0 for LEGIT only from 0", () => {
    expect(nextStage(0, fuseAll([sig("LEGIT_MARKER")]))).toBe(0);
  });
});
