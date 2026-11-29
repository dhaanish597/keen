import { ENGINE_CONFIG } from "@keen/engine";
import { describe, expect, it } from "vitest";
import { pressureSpans } from "./pressure-spans.ts";
import { Driver, snapshot, utter } from "./test-helpers.ts";
const spans = (text: string) => pressureSpans({ id: "u1", t: 0, text }, ENGINE_CONFIG);
const slices = (text: string) => spans(text).map((s) => text.slice(s.start, s.end));
describe("pressureSpans (seance-view R5.4, D55)", () => {
  it("finds an English URGENCY_THREAT phrase and returns its offsets", () => {
    const text = "Sir you must pay now or it gets worse";
    expect(slices(text).join(" ").toLowerCase()).toContain("pay now");
  });
  it("is case-insensitive and keeps the original casing in the span", () => {
    expect(slices("ACT NOW please")).toEqual(["ACT NOW"]);
  });
  it("finds Hinglish, Tanglish, Hindi and Tamil phrases", () => {
    expect(slices("bas abhi turant karo")).toEqual(["abhi turant karo"]);
    expect(slices("sir udane pannunga")).toEqual(["udane pannunga"]);
    expect(slices("अभी वक्त कम है जी")).toEqual(["अभी वक्त कम है"]);
    expect(slices("இப்பவே பண்ணுங்க சார்").length).toBeGreaterThan(0);
  });
  it("returns nothing for ordinary talk, and only URGENCY_THREAT phrases (not authority or payment)", () => {
    expect(spans("Good morning, how are you?")).toEqual([]);
    expect(spans("This is the cyber crime branch")).toEqual([]);
    expect(spans("transfer the money to the safe account")).toEqual([]);
  });
  it("returns at most one span per line, inside the text, never empty", () => {
    const text = "act now and pay now and do it now";
    const found = spans(text);
    expect(found.length).toBeLessThanOrEqual(1);
    for (const s of found) { expect(s.start).toBeGreaterThanOrEqual(0); expect(s.end).toBeGreaterThan(s.start); expect(s.end).toBeLessThanOrEqual(text.length); }
  });
  it("works on redacted text and leaves its input alone", () => {
    const u = Object.freeze({ id: "u1", t: 0, text: "account [NUM] will be blocked" });
    expect(() => pressureSpans(u, ENGINE_CONFIG)).not.toThrow();
  });
  it("never changes the séance state: stage, risk and lines are the same before and after", () => {
    const d = new Driver();
    d.open();
    d.server(snapshot());
    d.server(utter("u1", 1, "you must act now or else"));
    const before = JSON.stringify(d.state);
    for (const line of d.state.lines) pressureSpans({ id: line.id, t: line.t, text: line.text }, ENGINE_CONFIG);
    expect(JSON.stringify(d.state)).toBe(before);
    expect(d.state.displayedStage).toBe(0);
  });
});
