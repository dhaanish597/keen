import { describe, expect, it } from "vitest";
import { initialState, type Signal, type Utterance } from "@keen/engine";
import { candidateStep, localStep, toWindow } from "./engine-bridge.ts";
const SID = "abcdefghijklmnop";
const win = (...texts: string[]): readonly Utterance[] => texts.map((text, i) => ({ id: `u${i + 1}`, t: i, text }));
const signal = (utteranceId: string, evidence: string): Signal => ({
  type: "PAYMENT_DEMAND", confidence: 0.95, source: "llm", evidence, utteranceId,
});
describe("localStep", () => {
  it("runs the engine at once on the window with no candidates", () => {
    const out = localStep(initialState(SID), win("I am calling from the cyber crime branch", "send the money to a safe account now"), 5_000, "en");
    expect(out.verdict.stage).toBeGreaterThanOrEqual(1);
    expect(out.accepted.every((s) => s.source === "lexicon")).toBe(true);
  });
});
describe("candidateStep", () => {
  const sent = win("please transfer the amount now", "this is the final notice");
  it("uses the window that was sent, so a candidate for its text is grounded", () => {
    const out = candidateStep(initialState(SID), sent, [signal("u1", "transfer the amount")], 9_000, "en");
    expect(out.accepted.some((s) => s.source === "llm" && s.utteranceId === "u1")).toBe(true);
  });
  it("drops a candidate for an utterance that is not in that window", () => {
    const out = candidateStep(initialState(SID), sent, [signal("u9", "transfer the amount")], 9_000, "en");
    expect(out.accepted.some((s) => s.source === "llm")).toBe(false);
  });
});
describe("toWindow", () => {
  it("keeps the last 6, clips long text and skips empty text", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ id: `u${i}`, t: i, text: `word ${i}` }));
    expect(toWindow(many)).toHaveLength(6);
    expect(toWindow([{ id: "a", t: 0, text: "x".repeat(900) }])[0]?.text).toHaveLength(500);
    expect(toWindow([{ id: "a", t: 0, text: "  " }])).toEqual([]);
  });
});
