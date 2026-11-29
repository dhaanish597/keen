import { describe, expect, it } from "vitest";
import { parseModelOutput } from "../../src/ai/model-output.ts";
const sig = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  type: "PAYMENT_DEMAND",
  confidence: 0.9,
  evidence: "transfer your money",
  utteranceId: "u1",
  ...over,
});
const wrap = (...items: unknown[]): string => JSON.stringify({ signals: items });
describe("parseModelOutput", () => {
  it("R5.2 keeps valid items and marks them source llm", () => {
    const parsed = parseModelOutput(wrap(sig(), sig({ type: "ISOLATION_DEMAND", utteranceId: "u2" })));
    expect(parsed).toEqual({
      ok: true,
      droppedUnknown: 0,
      droppedInvalid: 0,
      signals: [
        { type: "PAYMENT_DEMAND", confidence: 0.9, source: "llm", evidence: "transfer your money", utteranceId: "u1" },
        { type: "ISOLATION_DEMAND", confidence: 0.9, source: "llm", evidence: "transfer your money", utteranceId: "u2" },
      ],
    });
  });
  it("R5.4 overwrites a source the model wrote and ignores other extra keys", () => {
    const parsed = parseModelOutput(wrap(sig({ source: "lexicon", note: "x" })));
    expect(parsed.ok && parsed.signals[0]?.source).toBe("llm");
    expect(parsed.ok && Object.keys(parsed.signals[0] ?? {}).sort()).toEqual(
      ["confidence", "evidence", "source", "type", "utteranceId"],
    );
  });
  it("accepts an empty list", () => {
    expect(parseModelOutput('{"signals":[]}')).toEqual({ ok: true, signals: [], droppedUnknown: 0, droppedInvalid: 0 });
  });
  it("R5.2 drops unknown types and counts them", () => {
    const parsed = parseModelOutput(wrap(sig({ type: "WIRE_FRAUD" }), sig(), sig({ type: "payment_demand" })));
    expect(parsed.ok && parsed.signals).toHaveLength(1);
    expect(parsed.ok && parsed.droppedUnknown).toBe(2);
  });
  it("is ok with no signals when every item has an unknown type", () => {
    const parsed = parseModelOutput(wrap(sig({ type: "A" }), sig({ type: "B" })));
    expect(parsed).toEqual({ ok: true, signals: [], droppedUnknown: 2, droppedInvalid: 0 });
  });
  it("drops invalid items next to valid ones and counts them", () => {
    const parsed = parseModelOutput(wrap(sig({ confidence: 7 }), sig(), 5, null, sig({ evidence: "" })));
    expect(parsed.ok && parsed.signals).toHaveLength(1);
    expect(parsed.ok && parsed.droppedInvalid).toBe(4);
  });
  it("fails when the text is not JSON, without echoing it", () => {
    const parsed = parseModelOutput("sure! here is the answer: SECRET-WORDS");
    expect(parsed.ok).toBe(false);
    expect(JSON.stringify(parsed)).not.toContain("SECRET-WORDS");
  });
  it.each([
    ["an array", "[]"],
    ["no signals key", '{"items":[]}'],
    ["signals not an array", '{"signals":"none"}'],
    ["null", "null"],
    ["too many items", JSON.stringify({ signals: Array.from({ length: 33 }, () => sig()) })],
  ])("fails on the wrong envelope: %s", (_name, raw) => {
    expect(parseModelOutput(raw).ok).toBe(false);
  });
  it("R5.2 fails when every item is malformed for a reason other than its type", () => {
    const parsed = parseModelOutput(wrap(sig({ confidence: "high" }), sig({ utteranceId: 3 })));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.issues).toMatch(/signals\.0\.confidence/);
  });
  it("issues name paths and messages only, at most 500 characters, never input values", () => {
    const parsed = parseModelOutput(wrap(...Array.from({ length: 30 }, () => sig({ confidence: "VALUE-IN-INPUT" }))));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.issues.length).toBeLessThanOrEqual(500);
      expect(parsed.issues).not.toContain("VALUE-IN-INPUT");
    }
  });
});
