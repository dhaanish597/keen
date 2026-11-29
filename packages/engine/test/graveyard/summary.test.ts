import { describe, expect, it } from "vitest";
import { EXPLANATION_KEYS } from "../../src/explain.ts";
import { FAMILY_LEXICON } from "../../src/graveyard/family-guess.ts";
import { TombstoneSubmitSchema } from "../../src/graveyard/schema.ts";
import { buildCallSummary, stageTrail, toTombstone } from "../../src/graveyard/summary.ts";
import type { SummaryVerdict } from "../../src/graveyard/summary.ts";
import type { SignalType } from "../../src/signals.ts";

const v = (stage: SummaryVerdict["stage"], signalTypes: SignalType[], explanation = ["explain.none"] as SummaryVerdict["explanation"]): SummaryVerdict => ({
  stage,
  signalTypes,
  explanation,
});

describe("stageTrail (replay-graveyard 7.2)", () => {
  it("lists stages in the order their first signal appeared, each once", () => {
    const history: SignalType[][] = [
      ["AUTHORITY_CLAIM"],
      ["AUTHORITY_CLAIM", "ACCUSATION"],
      ["AUTHORITY_CLAIM", "ACCUSATION", "URGENCY_THREAT"],
      ["AUTHORITY_CLAIM", "ACCUSATION", "URGENCY_THREAT", "ISOLATION_DEMAND"],
    ];
    expect(stageTrail(history)).toEqual([1, 2, 4, 3]);
  });
  it("counts a second type of an already listed stage once", () => {
    expect(stageTrail([["AUTHORITY_CLAIM"], ["AUTHORITY_CLAIM", "EMOTIONAL_LEVER", "PROMISE_OF_GAIN"]])).toEqual([1]);
  });
  it("ignores LEGIT_MARKER", () => {
    expect(stageTrail([["LEGIT_MARKER"], ["LEGIT_MARKER", "ACCUSATION"]])).toEqual([2]);
    expect(stageTrail([["LEGIT_MARKER"]])).toEqual([]);
  });
  it("maps each stage-5 type to stage 5", () => {
    for (const type of ["CREDENTIAL_REQUEST", "REMOTE_ACCESS", "PAYMENT_DEMAND"] as const) expect(stageTrail([[type]])).toEqual([5]);
  });
  it("orders types that arrive together by stage, so the trail is deterministic", () => {
    expect(stageTrail([["PAYMENT_DEMAND", "AUTHORITY_CLAIM"]])).toEqual([1, 5]);
  });
  it("is empty for an empty history", () => {
    expect(stageTrail([])).toEqual([]);
  });
});

describe("buildCallSummary", () => {
  const verdicts = [
    v(1, ["AUTHORITY_CLAIM"], ["explain.signal.authority_claim"]),
    v(3, ["AUTHORITY_CLAIM", "ISOLATION_DEMAND"], ["explain.combo.authority_isolation", "explain.signal.isolation_demand"]),
    v(5, ["AUTHORITY_CLAIM", "ISOLATION_DEMAND", "PAYMENT_DEMAND"], ["explain.combo.authority_payment", "explain.signal.payment_demand"]),
  ];
  it("takes stage, trail and explanation from the verdicts and the family from the texts", () => {
    const summary = buildCallSummary({ verdicts, redactedTexts: ["this is the cyber crime branch", "stay on a video call"] }, FAMILY_LEXICON);
    expect(summary).toEqual({
      maxStage: 5,
      trail: [1, 3, 5],
      explanation: ["explain.combo.authority_payment", "explain.signal.payment_demand"],
      family: "digital_arrest",
    });
  });
  it("gives unknown when the texts name no family", () => {
    expect(buildCallSummary({ verdicts, redactedTexts: ["hello"] }, FAMILY_LEXICON).family).toBe("unknown");
  });
  it("is empty and quiet for a call with no verdicts", () => {
    expect(buildCallSummary({ verdicts: [], redactedTexts: [] }, FAMILY_LEXICON)).toEqual({
      maxStage: 0,
      trail: [],
      explanation: ["explain.none"],
      family: "unknown",
    });
  });
  it("does not change its input", () => {
    const copy = JSON.parse(JSON.stringify(verdicts)) as typeof verdicts;
    buildCallSummary({ verdicts, redactedTexts: ["x"] }, FAMILY_LEXICON);
    expect(verdicts).toEqual(copy);
  });
});

describe("toTombstone", () => {
  const summary = { maxStage: 5, trail: [1, 3, 5], explanation: ["explain.signal.payment_demand"], family: "bank_kyc" } as const;
  const extra = { lang: "hi", day: "2026-11-29", source: "live" } as const;
  it("adds language, day and source, and passes the strict schema", () => {
    const body = toTombstone(summary, extra);
    expect(body).toEqual({ ...summary, ...extra });
    expect(TombstoneSubmitSchema.safeParse(body).success).toBe(true);
  });
  it("is null below stage 3, because only scripts that reached isolation are buried", () => {
    expect(toTombstone({ ...summary, maxStage: 2, trail: [1, 2] }, extra)).toBeNull();
    expect(toTombstone({ ...summary, maxStage: 0, trail: [] }, extra)).toBeNull();
  });
  it("is null when the trail and the stage disagree, and when the day is not a date", () => {
    expect(toTombstone({ ...summary, trail: [1, 3] }, extra)).toBeNull();
    expect(toTombstone(summary, { ...extra, day: "yesterday" })).toBeNull();
  });
  it("only ever uses explanation keys from the closed set", () => {
    const body = toTombstone(summary, extra);
    for (const key of body?.explanation ?? []) expect(EXPLANATION_KEYS).toContain(key);
  });
});
