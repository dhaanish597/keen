import { test } from "@fast-check/vitest";
import * as fc from "fast-check";
import { describe, expect } from "vitest";
import { parseModelOutput } from "../../src/ai/model-output.ts";
import { groundSignals } from "../../src/grounding.ts";
import { SIGNAL_TYPES } from "../../src/signals.ts";
const RUNS = { numRuns: 300 };
const known = new Set<string>(SIGNAL_TYPES);
const text = fc.string({ minLength: 1, maxLength: 120 });
const unknownType = fc.oneof(fc.string(), fc.constantFrom("authority_claim", "AUTHORITY_CLAIM ", "", "__proto__", "WIRE_FRAUD")).filter((t) => !known.has(t));
// A grounded item: evidence is a substring of its utterance text.
const grounded = fc
  .record({ type: fc.constantFrom(...SIGNAL_TYPES), confidence: fc.double({ min: 0, max: 1, noNaN: true }), body: text, id: fc.constantFrom("u1", "u2", "u3") })
  .chain((g) =>
    fc.tuple(fc.nat(g.body.length - 1), fc.nat(g.body.length - 1)).map(([a, b]) => {
      const start = Math.min(a, b);
      const evidence = g.body.slice(start, Math.max(a, b) + 1);
      return { type: g.type, confidence: g.confidence, evidence, utteranceId: g.id, body: g.body };
    }),
  );
const junk = unknownType.map((type) => ({ type, confidence: 0.9, evidence: "x", utteranceId: "u1" }));
describe("P15 unknown signal types are dropped", () => {
  test.prop([fc.array(fc.oneof(grounded.map((g) => ({ ok: true as const, g })), junk.map((g) => ({ ok: false as const, g }))), { maxLength: 20 })], RUNS)(
    "P15 · R5.2 only closed-enum signals come out, and every valid grounded item survives",
    (items) => {
      const raw = JSON.stringify({ signals: items.map(({ g }) => ("body" in g ? { type: g.type, confidence: g.confidence, evidence: g.evidence, utteranceId: g.utteranceId } : g)) });
      const parsed = parseModelOutput(raw);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) return;
      for (const s of parsed.signals) expect(known.has(s.type)).toBe(true);
      const keep = items.filter((i) => i.ok).map((i) => i.g as { type: string; evidence: string; utteranceId: string });
      expect(parsed.signals.map((s) => [s.type, s.evidence, s.utteranceId])).toEqual(keep.map((k) => [k.type, k.evidence, k.utteranceId]));
      expect(parsed.droppedUnknown).toBe(items.length - keep.length);
      // A window whose utterances hold each item's own text: every kept item is grounded.
      const texts = new Map<string, string>();
      for (const i of items) if (i.ok && "body" in i.g) texts.set(i.g.utteranceId, `${texts.get(i.g.utteranceId) ?? ""}${i.g.body}\n`);
      const full = ["u1", "u2", "u3"].map((id, t) => ({ id, t, text: texts.get(id) ?? "-" }));
      expect(groundSignals(parsed.signals, full)).toHaveLength(parsed.signals.length);
    },
  );
  test.prop([fc.string({ maxLength: 200 })], RUNS)("P15 · never throws on any text", (raw) => {
    expect(() => parseModelOutput(raw)).not.toThrow();
  });
});
