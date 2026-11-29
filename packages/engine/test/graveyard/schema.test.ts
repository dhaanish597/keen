import { describe, expect, it } from "vitest";
import { EXPLANATION_KEYS } from "../../src/explain.ts";
import { FAMILIES } from "../../src/graveyard/families.ts";
import {
  CursorSchema,
  GraveyardPageSchema,
  TombstoneSchema,
  TombstoneSubmitSchema,
} from "../../src/graveyard/schema.ts";

const submit = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  family: "digital_arrest",
  maxStage: 5,
  trail: [1, 2, 4, 3, 5],
  explanation: ["explain.combo.authority_payment", "explain.signal.payment_demand"],
  lang: "en",
  day: "2026-11-29",
  source: "replay",
  ...over,
});
const row = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  ...submit(),
  id: "abcdefghijkl",
  status: "approved",
  approvedDay: "2026-11-30",
  ...over,
});

describe("TombstoneSubmitSchema (replay-graveyard 7.2, 8.2)", () => {
  it("accepts a valid tombstone", () => {
    expect(TombstoneSubmitSchema.safeParse(submit()).success).toBe(true);
  });
  it("accepts every family and unknown, and nothing else", () => {
    for (const family of [...FAMILIES, "unknown"]) expect(TombstoneSubmitSchema.safeParse(submit({ family })).success).toBe(true);
    expect(TombstoneSubmitSchema.safeParse(submit({ family: "lottery" })).success).toBe(false);
    expect(TombstoneSubmitSchema.safeParse(submit({ family: "Digital arrest" })).success).toBe(false);
  });
  it("accepts every explanation key", () => {
    for (const key of EXPLANATION_KEYS) expect(TombstoneSubmitSchema.safeParse(submit({ explanation: [key] })).success).toBe(true);
  });
  it.each([
    ["an unknown explanation key", { explanation: ["explain.signal.authority_claim", "please call 98765"] }],
    ["an empty explanation", { explanation: [] }],
    ["four explanation keys", { explanation: EXPLANATION_KEYS.slice(0, 4) }],
    ["a repeated explanation key", { explanation: ["explain.legit", "explain.legit"] }],
    ["max stage 2", { maxStage: 2, trail: [1, 2] }],
    ["max stage 6", { maxStage: 6 }],
    ["max stage as a string", { maxStage: "5" }],
    ["an empty trail", { trail: [] }],
    ["a trail with stage 0", { trail: [0, 1, 5] }],
    ["a trail with stage 6", { trail: [1, 6], maxStage: 5 }],
    ["a repeated trail stage", { trail: [1, 2, 2, 5] }],
    ["a trail longer than 5", { trail: [1, 2, 3, 4, 5, 5] }],
    ["a trail whose max differs from maxStage", { trail: [1, 2, 3], maxStage: 5 }],
    ["a language outside en, hi, ta", { lang: "fr" }],
    ["a day that is not a date", { day: "29-11-2026" }],
    ["a day with a time", { day: "2026-11-29T10:00:00Z" }],
    ["an impossible day", { day: "2026-02-30" }],
    ["a source outside live and replay", { source: "web" }],
    ["an extra field", { note: "he said call me on 9876543210" }],
    ["an id field (the server assigns it)", { id: "abcdefghijkl" }],
    ["a status field", { status: "approved" }],
  ])("rejects %s", (_name, over) => {
    expect(TombstoneSubmitSchema.safeParse(submit(over)).success).toBe(false);
  });
  it("rejects a missing field and a non-object", () => {
    const { day: _day, ...rest } = submit();
    expect(TombstoneSubmitSchema.safeParse(rest).success).toBe(false);
    for (const value of [null, "x", 5, [], undefined]) expect(TombstoneSubmitSchema.safeParse(value).success).toBe(false);
  });
  it("accepts a trail in any order when the stages are distinct and the maximum matches", () => {
    expect(TombstoneSubmitSchema.safeParse(submit({ maxStage: 4, trail: [4, 1, 3] })).success).toBe(true);
  });
});

describe("TombstoneSchema (a stored row)", () => {
  it("accepts approved with a day and pending without one", () => {
    expect(TombstoneSchema.safeParse(row()).success).toBe(true);
    expect(TombstoneSchema.safeParse(row({ status: "pending", approvedDay: null })).success).toBe(true);
  });
  it.each([
    ["approved without an approval day", { approvedDay: null }],
    ["pending with an approval day", { status: "pending" }],
    ["a status outside pending and approved", { status: "rejected" }],
    ["a short id", { id: "abc" }],
    ["an id with a dot", { id: "abc.defghijk" }],
    ["an extra field", { sessionId: "x" }],
  ])("rejects %s", (_name, over) => {
    expect(TombstoneSchema.safeParse(row(over)).success).toBe(false);
  });
});

describe("GraveyardPageSchema and CursorSchema", () => {
  it("accepts a page of up to 20 with a cursor or null", () => {
    expect(GraveyardPageSchema.safeParse({ ok: true, tombstones: [row()], nextCursor: "2026-11-30.abcdefghijkl" }).success).toBe(true);
    expect(GraveyardPageSchema.safeParse({ ok: true, tombstones: [], nextCursor: null }).success).toBe(true);
    expect(GraveyardPageSchema.safeParse({ ok: true, tombstones: Array(21).fill(row()), nextCursor: null }).success).toBe(false);
  });
  it("a cursor is a day, a dot and an id", () => {
    expect(CursorSchema.safeParse("2026-11-30.abcdefghijkl").success).toBe(true);
    for (const bad of ["", "abc", "2026-11-30", "2026-11-30.short", "2026-11-30.abcdefghijkl ", "x".repeat(65)]) {
      expect(CursorSchema.safeParse(bad).success).toBe(false);
    }
  });
});
