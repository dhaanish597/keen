import { describe, expect, it } from "vitest";
import { redactWindow } from "@keen/engine";
import { REPLAY, replayLines } from "../src/replay.ts";
const SCAM = [
  "This is the Cyber Crime Branch calling about your parcel.",
  "You are under investigation, do not tell anyone and do not cut the call.",
  "Transfer the money to the safe account now.",
];
describe("replayLines", () => {
  it("gives one trace row per line, numbered from 1, and a final verdict", () => {
    const result = replayLines(SCAM, "en");
    expect(result.trace.map((r) => r.line)).toEqual([1, 2, 3]);
    expect(result.trace.map((r) => r.stage)).toEqual([1, 3, 5]);
    expect(result.trace.map((r) => r.events)).toEqual([[], ["cut_in", "taar"], ["keen"]]);
    expect(result.verdict.stage).toBe(5);
    expect(result.verdict.risk).toBe(85);
  });
  it("names evidence by line id u001, u002 and so on", () => {
    const ids = replayLines(SCAM, "en").verdict.signals.map((s) => s.utteranceId);
    expect(ids).toEqual(expect.arrayContaining(["u001", "u002", "u003"]));
  });
  it("accepts line objects and ignores the speaker", () => {
    const objects = SCAM.map((text, i) => ({ speaker: i % 2 === 0 ? ("caller" as const) : ("user" as const), text }));
    expect(replayLines(objects, "en")).toEqual(replayLines(SCAM, "en"));
  });
  it("uses only the last 6 lines as the window", () => {
    const filler = Array.from({ length: 8 }, () => "okay then");
    const result = replayLines(["do not tell anyone about this", ...filler], "en");
    expect(result.verdict.signals.map((s) => s.type)).toContain("ISOLATION_DEMAND");
    expect(result.trace.at(-1)?.stage).toBe(3);
  });
  it("redacts the whole input first, so a number split across lines never appears", () => {
    const lines = ["my account is 98765", "43210 please", "tell me the OTP 481516"];
    const result = replayLines(lines, "en");
    expect(result.redacted).toEqual(redactWindow(lines));
    expect(JSON.stringify(result)).not.toMatch(/\d{5}/);
  });
  it("is deterministic", () => {
    expect(JSON.stringify(replayLines(SCAM, "hi"))).toBe(JSON.stringify(replayLines(SCAM, "hi")));
  });
  it("exposes its limits", () => {
    expect(REPLAY).toMatchObject({ maxLines: 200, maxLineChars: 500, maxTotalChars: 50_000, stepMs: 1000 });
  });
});
