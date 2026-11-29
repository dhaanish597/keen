import { describe, expect, it } from "vitest";
import { buildReport, formatLogLine, maskDigits, type LogEntry } from "./log.ts";

const final = (over: Partial<LogEntry> = {}): LogEntry => ({
  id: 1,
  kind: "final",
  elapsedMs: 72_000,
  text: "hello there",
  confidence: 0.874,
  flags: [],
  ...over,
});

describe("maskDigits", () => {
  it("masks digit runs of four or more, including spaced and non-ASCII digits", () => {
    expect(maskDigits("my otp is 4821")).toBe("my otp is [NUM]");
    expect(maskDigits("call 98 76 54 32 10")).toBe("call [NUM]");
    expect(maskDigits("कोड १२३४५")).toBe("कोड [NUM]");
  });
  it("leaves short numbers alone", () => {
    expect(maskDigits("wait 5 minutes, 120 rupees")).toBe("wait 5 minutes, 120 rupees");
  });
});

describe("formatLogLine", () => {
  it("shows time, kind, confidence and text for a final", () => {
    expect(formatLogLine(final())).toBe("[01:12] FINAL conf 0.87: hello there");
  });
  it("appends flags", () => {
    const line = formatLogLine(final({ flags: ["possible self-echo: captured while speaking"] }));
    expect(line).toBe("[01:12] FINAL conf 0.87: hello there [possible self-echo: captured while speaking]");
  });
  it("omits confidence for non-final entries", () => {
    const line = formatLogLine(final({ kind: "error", confidence: null, text: "no-speech" }));
    expect(line).toBe("[01:12] ERROR: no-speech");
  });
  it("masks digit runs in the text", () => {
    expect(formatLogLine(final({ text: "otp 123456" }))).toContain("otp [NUM]");
  });
});

describe("buildReport", () => {
  it("puts the settings first and the entries after", () => {
    const report = buildReport({
      generatedAt: "2026-11-02T10:00:00.000Z",
      userAgent: "UA/1",
      settings: ["Language: en-IN", "Pause while speaking: ON"],
      entries: [final()],
    });
    const lines = report.split("\n");
    expect(lines[0]).toBe("Keen spike log, 2026-11-02T10:00:00.000Z");
    expect(lines).toContain("User agent: UA/1");
    expect(lines).toContain("Language: en-IN");
    expect(lines[lines.length - 1]).toBe("[01:12] FINAL conf 0.87: hello there");
  });
});
