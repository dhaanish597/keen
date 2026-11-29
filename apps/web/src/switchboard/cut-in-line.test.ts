import { describe, expect, it } from "vitest";
import { NOTIFY_WAIT_MS, chooseCutInLine } from "./cut-in-line.ts";
describe("chooseCutInLine (R14.3, P31)", () => {
  it("is cutin.alerted only when the session is notified", () => {
    expect(chooseCutInLine(true)).toBe("cutin.alerted");
    expect(chooseCutInLine(false)).toBe("cutin.listening");
  });
  it("the station waits 3 s for a notification before it speaks the listening line", () => {
    expect(NOTIFY_WAIT_MS).toBe(3000);
  });
});
