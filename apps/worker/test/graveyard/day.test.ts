import { fc, test } from "../../../../packages/engine/test/ai/fc.ts";
import { describe, expect, it } from "vitest";
import { dayWithinOne, indiaDay } from "../../src/graveyard/day.ts";

const at = (iso: string): number => Date.parse(iso);

describe("indiaDay (replay-graveyard 8.2): the calendar day at UTC+05:30", () => {
  it("rolls over at 18:30 UTC", () => {
    expect(indiaDay(at("2026-11-29T18:29:59.999Z"))).toBe("2026-11-29");
    expect(indiaDay(at("2026-11-29T18:30:00.000Z"))).toBe("2026-11-30");
  });
  it("is the same as UTC in the early hours of the UTC day only after 05:30 India time", () => {
    expect(indiaDay(at("2026-11-29T00:00:00Z"))).toBe("2026-11-29");
    expect(indiaDay(at("2026-11-29T12:00:00Z"))).toBe("2026-11-29");
  });
  it("crosses a month and a year", () => {
    expect(indiaDay(at("2026-11-30T19:00:00Z"))).toBe("2026-12-01");
    expect(indiaDay(at("2026-12-31T18:30:00Z"))).toBe("2027-01-01");
    expect(indiaDay(at("2028-02-28T18:30:00Z"))).toBe("2028-02-29");
  });
  test.prop([fc.integer({ min: 0, max: 4_102_444_800_000 })], { numRuns: 200 })("always YYYY-MM-DD", (now) => {
    expect(indiaDay(now)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("dayWithinOne", () => {
  const now = at("2026-11-29T10:00:00Z");
  it("accepts yesterday, today and tomorrow in India time", () => {
    for (const day of ["2026-11-28", "2026-11-29", "2026-11-30"]) expect(dayWithinOne(day, now)).toBe(true);
  });
  it("refuses two days away in either direction", () => {
    expect(dayWithinOne("2026-11-27", now)).toBe(false);
    expect(dayWithinOne("2026-12-01", now)).toBe(false);
    expect(dayWithinOne("2025-11-29", now)).toBe(false);
  });
  it("follows the India day, not the UTC day, at the boundary", () => {
    const late = at("2026-11-29T19:00:00Z"); // 00:30 on the 30th in India
    expect(dayWithinOne("2026-11-28", late)).toBe(false);
    expect(dayWithinOne("2026-12-01", late)).toBe(true);
  });
  it("works across a month end", () => {
    expect(dayWithinOne("2026-12-01", at("2026-11-30T10:00:00Z"))).toBe(true);
    expect(dayWithinOne("2026-11-30", at("2026-12-01T10:00:00Z"))).toBe(true);
  });
  it.each(["", "today", "2026-13-01", "2026-02-30", "2026-11-29T00:00", "20261129", "2026-1-9"])("refuses %j", (day) => {
    expect(dayWithinOne(day, now)).toBe(false);
  });
});
