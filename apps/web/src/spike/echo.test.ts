import { describe, expect, it } from "vitest";
import { classifyEcho, echoFlags, wordOverlap } from "./echo.ts";

const CUT_IN = "This is Keen, the operator. This call may be a scam. Please do not share any numbers.";
const BASE = { cutInText: CUT_IN, graceMs: 1_500, overlapThreshold: 0.5, minOverlapWords: 3 } as const;
const idle = { speaking: false, lastEndAt: null } as const;

describe("wordOverlap", () => {
  it("is 1 when every word of the final is in the cut-in", () => {
    expect(wordOverlap("this call may be a scam", CUT_IN)).toBe(1);
  });
  it("is 0 for unrelated text and for empty text", () => {
    expect(wordOverlap("please send money today", "hello world")).toBe(0);
    expect(wordOverlap("", CUT_IN)).toBe(0);
  });
  it("is the share of the final's words found in the cut-in", () => {
    expect(wordOverlap("this call is fine honestly", CUT_IN)).toBeCloseTo(3 / 5);
  });
  it("ignores case and punctuation", () => {
    expect(wordOverlap("THIS, CALL; may... be a SCAM!", CUT_IN)).toBe(1);
  });
});

describe("classifyEcho", () => {
  it("flags a final captured while the station was speaking", () => {
    const verdict = classifyEcho({ ...BASE, text: "hello", at: 5_000, speaking: true, lastEndAt: null });
    expect(verdict.possibleSelfEcho).toBe(true);
    expect(verdict.duringSpeech).toBe(true);
  });
  it("flags a final within the grace period after speech ended, inclusive of 1.5 s", () => {
    const at = 6_500;
    const verdict = classifyEcho({ ...BASE, ...idle, text: "hello", at, lastEndAt: 5_000 });
    expect(verdict.shortlyAfterSpeech).toBe(true);
    expect(verdict.possibleSelfEcho).toBe(true);
  });
  it("does not flag a final after the grace period", () => {
    const verdict = classifyEcho({ ...BASE, ...idle, text: "hello", at: 6_501, lastEndAt: 5_000 });
    expect(verdict.possibleSelfEcho).toBe(false);
  });
  it("flags words that overlap the cut-in by at least 50% even outside the time window", () => {
    const text = "this call may be a scam";
    const verdict = classifyEcho({ ...BASE, ...idle, text, at: 60_000, lastEndAt: 1_000 });
    expect(verdict.overlapFlag).toBe(true);
    expect(verdict.possibleSelfEcho).toBe(true);
  });
  it("does not flag overlap on very short finals", () => {
    const verdict = classifyEcho({ ...BASE, ...idle, text: "scam", at: 60_000, lastEndAt: null });
    expect(verdict.overlapFlag).toBe(false);
    expect(verdict.possibleSelfEcho).toBe(false);
  });
  it("does not flag ordinary caller speech when the station never spoke", () => {
    const text = "your parcel is held at customs";
    const verdict = classifyEcho({ ...BASE, ...idle, text, at: 3_000, lastEndAt: null });
    expect(verdict.possibleSelfEcho).toBe(false);
  });
});

describe("echoFlags", () => {
  it("lists a readable reason per trigger", () => {
    const verdict = classifyEcho({
      ...BASE,
      text: "this call may be a scam",
      at: 1_000,
      speaking: true,
      lastEndAt: null,
    });
    const flags = echoFlags(verdict);
    expect(flags[0]).toBe("possible self-echo: captured while speaking");
    expect(flags).toContain("overlaps cut-in text (100%)");
  });
  it("is empty for a clean final", () => {
    const verdict = classifyEcho({ ...BASE, ...idle, text: "hello there friend", at: 0, lastEndAt: null });
    expect(echoFlags(verdict)).toEqual([]);
  });
});
