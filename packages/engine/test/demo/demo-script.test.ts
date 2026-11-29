import { describe, expect, it } from "vitest";
import { DemoScriptSchema, TURN_GAP_MS, WORDS_PER_S, estimateRunS } from "../../src/demo/demo-script.ts";
import type { DemoScript } from "../../src/demo/demo-script.ts";

function make(overrides: Record<string, unknown> = {}): unknown {
  const turns = [
    { speaker: "caller", text: "good morning this is the cyber crime branch calling", t: 0 },
    { speaker: "user", text: "yes who is this", t: 4 },
    { speaker: "caller", text: "a parcel in your name has illegal things so stay on the line", t: 8 },
    { speaker: "caller", text: "do not tell anyone", t: 14 },
    { speaker: "caller", text: "you must pay a fine now", t: 20 },
    { speaker: "user", text: "okay one minute", t: 24 },
  ];
  return {
    id: "demo-digital_arrest-en-01",
    family: "digital_arrest",
    lang: "en",
    script: "latin",
    label: "scam",
    turns,
    stage_marks: [{ turn: 0, stage: 1 }],
    money_turn: 4,
    review: "done",
    demo: { titleKey: "replay.script.digital_arrest_en", expected: { maxStage: 5, cutIn: true, keen: true } },
    ...overrides,
  };
}

describe("DemoScriptSchema (replay-graveyard 1.2)", () => {
  it("accepts a valid scam script", () => {
    expect(DemoScriptSchema.safeParse(make()).success).toBe(true);
  });
  it("accepts a benign script with the benign id shape", () => {
    const parsed = DemoScriptSchema.safeParse(
      make({
        id: "demo-benign-bank_callback-en-01",
        family: "benign",
        label: "benign",
        benign_kind: "bank_callback",
        stage_marks: [],
        money_turn: null,
        demo: { titleKey: "replay.script.benign_bank_en", expected: { maxStage: 0, cutIn: false, keen: false } },
      }),
    );
    expect(parsed.success).toBe(true);
  });
  it.each([
    ["an id without the demo- prefix", { id: "digital_arrest-en-01" }],
    ["an id whose family differs from the family field", { id: "demo-bank_kyc-en-01" }],
    ["an id whose language differs from the lang field", { id: "demo-digital_arrest-hi-01" }],
    ["a one-digit counter", { id: "demo-digital_arrest-en-1" }],
    ["an unknown family", { family: "lottery", id: "demo-lottery-en-01" }],
    ["a missing demo block", { demo: undefined }],
    ["a bad title key", { demo: { titleKey: "title", expected: { maxStage: 5, cutIn: true, keen: true } } }],
    ["an expected stage of 6", { demo: { titleKey: "replay.script.x", expected: { maxStage: 6, cutIn: true, keen: true } } }],
    ["an extra field in demo", { demo: { titleKey: "replay.script.x", expected: { maxStage: 5, cutIn: true, keen: true }, x: 1 } }],
    ["an extra top-level field", { extra: true }],
    ["fewer than 6 turns", { turns: [{ speaker: "caller", text: "hello", t: 0 }] }],
    ["an unknown review state", { review: "maybe" }],
  ])("rejects %s", (_name, overrides) => {
    expect(DemoScriptSchema.safeParse(make(overrides)).success).toBe(false);
  });
  it("rejects a scam with a benign kind and a benign without one", () => {
    expect(DemoScriptSchema.safeParse(make({ benign_kind: "delivery" })).success).toBe(false);
    expect(
      DemoScriptSchema.safeParse(
        make({ id: "demo-benign-delivery-en-01", family: "benign", label: "benign", stage_marks: [], money_turn: null }),
      ).success,
    ).toBe(false);
  });
});

describe("estimateRunS (replay-graveyard 1.2, 3.1)", () => {
  // Hand computed. Turns: caller 5 words at t=0, user 2 words at t=4, caller 10 words at t=8.
  const script = DemoScriptSchema.parse(
    make({
      turns: [
        { speaker: "caller", text: "one two three four five", t: 0 },
        { speaker: "user", text: "ok fine", t: 4 },
        { speaker: "caller", text: "one two three four five six seven eight nine ten", t: 8 },
        { speaker: "caller", text: "a b c d e f", t: 9 },
        { speaker: "user", text: "ok", t: 10 },
        { speaker: "user", text: "ok", t: 11 },
      ],
    }),
  ) as DemoScript;
  it("uses the documented constants", () => {
    expect(WORDS_PER_S).toBe(2.5);
    expect(TURN_GAP_MS).toBe(300);
  });
  it("matches the hand computation at 1x", () => {
    // Turn i starts at max(start(i-1) + gap, end(i-1) + 0.3). Speech: caller words / 2.5, user 0.4 s a word.
    // 0: 0..2.0 | 1: max(0+4, 2.3)=4, 0.8 -> 4.8 | 2: max(4+4, 5.1)=8, 4.0 -> 12.0
    // 3: max(8+1, 12.3)=12.3, 2.4 -> 14.7 | 4: max(12.3+1, 15.0)=15.0, 0.4 -> 15.4
    // 5: max(15.0+1, 15.7)=16.0, 0.4 -> 16.4
    expect(estimateRunS(script, 1)).toBeCloseTo(16.4, 6);
  });
  it("matches the hand computation at 2x (rate 1.5, gaps halved)", () => {
    // 0: speech 5/3.75=1.3333 -> 1.3333 | 1: start max(2, 1.6333)=2, 0.4*2/2=0.4 -> 2.4
    // 2: start max(4, 2.7)=4, 10/3.75=2.6667 -> 6.6667 | 3: start max(4.5, 6.9667)=6.9667, 6/3.75=1.6 -> 8.5667
    // 4: start max(5, 8.8667)=8.8667, 0.2 -> 9.0667 | 5: start max(5.5, 9.3667)=9.3667, 0.2 -> 9.5667
    expect(estimateRunS(script, 2)).toBeCloseTo(9.5667, 3);
  });
  it("is faster at 2x than at 1x", () => {
    expect(estimateRunS(script, 2)).toBeLessThan(estimateRunS(script, 1));
  });
});
