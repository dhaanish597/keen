import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LangSchema } from "../../src/api.ts";
import { initialState, step } from "../../src/step.ts";
import { session, weights } from "./arbitraries.ts";
import { FIXTURE_CONFIG } from "./fixtures/lexicon.ts";
import { SESSION_ID, runSession, withWeights } from "./session-helpers.ts";

const lang = fc.constantFrom(...LangSchema.options);

describe("P09 · R8.7 verdicts do not depend on lang", () => {
  it("P09 · R8.7 any state, window and candidates give equal results for two languages", () => {
    fc.assert(
      fc.property(session, fc.nat(), lang, lang, weights, (inputs, cut, langA, langB, w) => {
        const config = withWeights(w);
        const prefix = inputs.slice(0, cut % inputs.length);
        const last = inputs[prefix.length] ?? inputs[0];
        if (last === undefined) return;
        const state = runSession(prefix, config).at(-1)?.state ?? initialState(SESSION_ID);
        const a = step(state, { ...last, lang: langA }, config);
        const b = step(state, { ...last, lang: langB }, config);
        expect(b).toEqual(a);
      }),
      { numRuns: 300 },
    );
  });

  it("P09 · R8.7 a whole session replayed in each language gives equal results", () => {
    fc.assert(
      fc.property(session, lang, (inputs, other) => {
        const relabelled = inputs.map((input) => ({ ...input, lang: other }));
        expect(runSession(relabelled)).toEqual(runSession(inputs));
      }),
      { numRuns: 200 },
    );
  });

  it("P09 · R8.7 phrases of every language list match whatever the session language", () => {
    for (const text of ["do not tell anyone", "किसी को मत बताना", "யாரிடமும் சொல்லாதீர்கள்", "kisi ko mat batana", "yaarukitta solladhinga"]) {
      const results = LangSchema.options.map((l) =>
        step(initialState(SESSION_ID), { now: 1, lang: l, candidates: [], window: [{ id: "u1", t: 0, text }] }, FIXTURE_CONFIG),
      );
      expect(results[0]?.verdict.stage).toBe(3);
      expect(results[1]).toEqual(results[0]);
      expect(results[2]).toEqual(results[0]);
    }
  });
});
