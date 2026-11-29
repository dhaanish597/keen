import { describe, expect, it } from "vitest";
import { indiaDay } from "./day.ts";

describe("indiaDay", () => {
  it("is the calendar day in India (UTC+05:30)", () => {
    expect(indiaDay(Date.UTC(2026, 10, 29, 12, 0))).toBe("2026-11-29");
    expect(indiaDay(Date.UTC(2026, 10, 29, 18, 29, 59))).toBe("2026-11-29");
    expect(indiaDay(Date.UTC(2026, 10, 29, 18, 30))).toBe("2026-11-30");
    expect(indiaDay(Date.UTC(2026, 11, 31, 20, 0))).toBe("2027-01-01");
  });
});
