import { describe, expect, it } from "vitest";
import weightsFile from "./rehearsal-weights.json" with { type: "json" };
import { WeightsFileSchema, feedbackBand, parseWeights, rehearsalScore } from "./score.ts";
import type { Behaviour, RehearsalWeights } from "./score.ts";

const W: RehearsalWeights = { rite: 2, hang_up: 3, risky: 3 };
const rite = (stage: Behaviour["stage"] = 1): Behaviour => ({ kind: "rite", stage });
const hang = (stage: Behaviour["stage"] = 3): Behaviour => ({ kind: "hang_up", stage });
const risky = (stage: Behaviour["stage"] = 2): Behaviour => ({ kind: "risky", stage });

describe("rehearsalScore (replay-graveyard 11.3)", () => {
  it("is 0 for no behaviour, and for weights that give no safe credit", () => {
    expect(rehearsalScore([], W)).toBe(0);
    expect(rehearsalScore([rite()], { rite: 0, hang_up: 0, risky: 0 })).toBe(0);
  });
  it("is 100 when every behaviour was safe, and 0 when every one was risky", () => {
    expect(rehearsalScore([rite(), rite(2), hang()], W)).toBe(100);
    expect(rehearsalScore([risky(), risky(4)], W)).toBe(0);
  });
  it("is the share of safe weight, rounded half up (hand computed)", () => {
    // S = 2 + 3 = 5, R = 3: 100 * 5 / 8 = 62.5 -> 63
    expect(rehearsalScore([rite(), hang(), risky()], W)).toBe(63);
    // S = 2, R = 3: 40
    expect(rehearsalScore([rite(), risky()], W)).toBe(40);
    // S = 4, R = 3: 57.14 -> 57
    expect(rehearsalScore([rite(), rite(), risky()], W)).toBe(57);
  });
  it("does not depend on the order of the behaviours", () => {
    expect(rehearsalScore([risky(), rite(), hang()], W)).toBe(rehearsalScore([hang(), rite(), risky()], W));
  });
  it("does not change its input", () => {
    const input = [rite(), risky()];
    const copy = JSON.parse(JSON.stringify(input));
    rehearsalScore(input, W);
    expect(input).toEqual(copy);
  });
  it("adding a safe behaviour never lowers it (examples)", () => {
    const base = [risky(), rite()];
    expect(rehearsalScore([...base, rite()], W)).toBeGreaterThanOrEqual(rehearsalScore(base, W));
    expect(rehearsalScore([...base, hang()], W)).toBeGreaterThanOrEqual(rehearsalScore(base, W));
  });
});

describe("the weights file", () => {
  it("parses, with non-negative integer weights and bands in order", () => {
    const parsed = WeightsFileSchema.parse(weightsFile);
    expect(parsed.weights).toEqual({ rite: 2, hang_up: 3, risky: 3 });
    expect(parsed.bands.steady).toBeGreaterThan(parsed.bands.learning);
  });
  it.each([
    ["a negative weight", { weights: { rite: -1, hang_up: 3, risky: 3 } }],
    ["a fractional weight", { weights: { rite: 1.5, hang_up: 3, risky: 3 } }],
    ["a missing weight", { weights: { rite: 1, hang_up: 3 } }],
    ["bands out of order", { bands: { steady: 30, learning: 60 } }],
    ["a band over 100", { bands: { steady: 120, learning: 40 } }],
    ["an extra field", { extra: 1 }],
  ])("rejects %s", (_name, over) => {
    expect(() => parseWeights({ ...weightsFile, ...over })).toThrow();
  });
});

describe("feedbackBand (kind feedback, never blaming)", () => {
  const bands = { steady: 70, learning: 40 };
  it("maps a score to one of three bands at the stated edges", () => {
    expect([100, 70].map((s) => feedbackBand(s, bands))).toEqual(["steady", "steady"]);
    expect([69, 40].map((s) => feedbackBand(s, bands))).toEqual(["learning", "learning"]);
    expect([39, 0].map((s) => feedbackBand(s, bands))).toEqual(["practice", "practice"]);
  });
});
