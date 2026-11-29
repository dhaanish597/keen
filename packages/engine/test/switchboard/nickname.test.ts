import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import { redact } from "../../src/redaction/redact.ts";
import { NICKNAME_MAX, parseNickname } from "../../src/switchboard/nickname.ts";
describe("parseNickname (R1.2)", () => {
  it.each(["Amma", "अम्मा", "அம்மா", "Dr. Rao's mom", "A-1"])("accepts %s", (name) => {
    expect(parseNickname(name)).toBe(name);
  });
  it("trims and NFC-normalises", () => {
    expect(parseNickname("  Ame\u0301lie  ")).toBe("Am\u00e9lie");
  });
  it("accepts exactly 24 code points and rejects 25", () => {
    expect(parseNickname("a".repeat(NICKNAME_MAX))).toBe("a".repeat(NICKNAME_MAX));
    expect(parseNickname("a".repeat(NICKNAME_MAX + 1))).toBeNull();
  });
  it("counts code points, not UTF-16 units", () => {
    expect(parseNickname("\u{1D7D8}".repeat(10))).not.toBeNull(); // 10 math digits, 20 units
  });
  it.each(["", "   ", "https://x.example", "www/x", "@amma", "a@b.co", "Amma 123456", "Amma 12 34 56",
    "अम्मा ०१२३४५६", "Amma\nHome", "Am\tma", "Amma!", "Amma_2", "Amma <b>"])("rejects %j", (name) => {
    expect(parseNickname(name)).toBeNull();
  });
  it("rejects non-strings", () => {
    expect(parseNickname(42)).toBeNull();
    expect(parseNickname(null)).toBeNull();
  });
  test.prop([fc.string({ maxLength: 40 })], { numRuns: 300 })(
    "R1.2 every accepted nickname is NFC, trimmed, 1..24 code points and unchanged by redact",
    (input) => {
      const out = parseNickname(input);
      if (out === null) return;
      expect(out).toBe(out.normalize("NFC"));
      expect(out).toBe(out.trim());
      expect([...out].length).toBeGreaterThanOrEqual(1);
      expect([...out].length).toBeLessThanOrEqual(NICKNAME_MAX);
      expect(redact(out)).toBe(out);
    },
  );
});
