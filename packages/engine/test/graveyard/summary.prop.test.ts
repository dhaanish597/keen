// P43 (summary part): no caller text reaches a call summary or a tombstone body.
import { fc, test } from "@fast-check/vitest";
import { describe, expect } from "vitest";
import { EXPLANATION_KEYS } from "../../src/explain.ts";
import { FAMILIES, FAMILY_OR_UNKNOWN } from "../../src/graveyard/families.ts";
import { FAMILY_LEXICON } from "../../src/graveyard/family-guess.ts";
import { TombstoneSubmitSchema } from "../../src/graveyard/schema.ts";
import { buildCallSummary, toTombstone } from "../../src/graveyard/summary.ts";
import type { SummaryVerdict } from "../../src/graveyard/summary.ts";
import { SIGNAL_TYPES, STAGE_OF } from "../../src/signals.ts";
import type { SignalType } from "../../src/signals.ts";

const LATIN = "abcdefghijklmnopqrstuvwxyz";
const DEVANAGARI = "अआइईउऊएऐओऔकखगघचछजझटठडढणतथदधनपफबभमयरलवशषसह";
const TAMIL = "அஆஇஈஉஊஎஏஐஒஓகஙசஞடணதநபமயரலவழளறன";
const word = (alphabet: string): fc.Arbitrary<string> =>
  fc.array(fc.constantFrom(...alphabet), { minLength: 5, maxLength: 12 }).map((c) => c.join(""));
// A marker is wrapped in brackets that no fixed vocabulary contains, so finding it means it leaked.
const marker = fc
  .oneof(word(LATIN), word(DEVANAGARI), word(TAMIL), fc.stringMatching(/^[0-9]{6,12}$/))
  .map((m) => `\u27e6${m}\u27e7`);
const cue = fc.constantFrom(...FAMILIES.flatMap((f) => FAMILY_LEXICON.families[f].en));
const text = fc.tuple(marker, fc.array(cue, { maxLength: 4 })).map(([m, cues]) => [m, ...cues].join(" "));

// Verdict histories that look like the engine's: cumulative signal sets, stage the highest stage present.
const history: fc.Arbitrary<SummaryVerdict[]> = fc
  .array(fc.tuple(fc.constantFrom(...SIGNAL_TYPES), fc.subarray([...EXPLANATION_KEYS], { minLength: 1, maxLength: 3 })), { minLength: 1, maxLength: 12 })
  .map((steps) => {
    const seen: SignalType[] = [];
    return steps.map(([type, explanation]) => {
      if (!seen.includes(type)) seen.push(type);
      const stage = Math.max(0, ...seen.map((t) => STAGE_OF[t])) as SummaryVerdict["stage"];
      return { stage, signalTypes: [...seen], explanation };
    });
  });

describe("P43 · R7.1 R7.2 no caller text reaches a tombstone (summary part)", () => {
  test.prop([history, fc.array(text, { maxLength: 10 })], { numRuns: 300 })(
    "P43 the summary holds no marker and only closed-set values",
    (verdicts, redactedTexts) => {
      const summary = buildCallSummary({ verdicts, redactedTexts }, FAMILY_LEXICON);
      const json = JSON.stringify(summary);
      for (const m of redactedTexts.flatMap((t) => t.match(/\u27e6[^\u27e7]*\u27e7/g) ?? [])) expect(json).not.toContain(m);
      expect(json).not.toContain("\u27e6");
      expect(FAMILY_OR_UNKNOWN).toContain(summary.family);
      for (const key of summary.explanation) expect(EXPLANATION_KEYS).toContain(key);
      for (const stage of summary.trail) expect([1, 2, 3, 4, 5]).toContain(stage);
      expect(new Set(summary.trail).size).toBe(summary.trail.length);
    },
  );
  test.prop([history, fc.array(text, { maxLength: 10 }), fc.constantFrom("en", "hi", "ta"), fc.constantFrom("live", "replay")], { numRuns: 300 })(
    "P43 a tombstone body is null or passes the strict schema, and holds no marker",
    (verdicts, redactedTexts, lang, source) => {
      const summary = buildCallSummary({ verdicts, redactedTexts }, FAMILY_LEXICON);
      const body = toTombstone(summary, { lang, day: "2026-11-29", source });
      if (body === null) return;
      expect(TombstoneSubmitSchema.safeParse(body).success).toBe(true);
      expect(JSON.stringify(body)).not.toContain("\u27e6");
      expect(Object.keys(body).sort()).toEqual(["day", "explanation", "family", "lang", "maxStage", "source", "trail"]);
    },
  );
  test.prop([history], { numRuns: 200 })("P43 a consistent history that reaches stage 3 always gives a body", (verdicts) => {
    const summary = buildCallSummary({ verdicts, redactedTexts: [] }, FAMILY_LEXICON);
    const body = toTombstone(summary, { lang: "en", day: "2026-11-29", source: "live" });
    expect(body === null).toBe(summary.maxStage < 3);
  });
});
