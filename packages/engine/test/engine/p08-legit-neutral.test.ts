import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { matchWindow } from "../../src/matcher.ts";
import { ENGINE_CONFIG } from "../../src/config/load.ts";
import { BUNDLED_LEGIT_PHRASES, LEGIT_FIXTURE_PHRASES, legitTextOf, weights } from "./arbitraries.ts";
import { FIXTURE_CONFIG } from "./fixtures/lexicon.ts";
import { isNeutral, legitSession } from "./legit-helpers.ts";
import { runSession, withWeights } from "./session-helpers.ts";

const MAX_EXCLUDED_SHARE = 0.1;

describe("P08 · R8.8 legitimate and neutral talk never reaches the keen", () => {
  it("P08 · R8.8 no keen, stage < 5 and risk < 70, for any weights", () => {
    let total = 0;
    let excluded = 0;
    fc.assert(
      fc.property(legitSession(legitTextOf(LEGIT_FIXTURE_PHRASES)), weights, (inputs, w) => {
        total += 1;
        if (!inputs.every((input) => isNeutral(input.window, FIXTURE_CONFIG))) {
          excluded += 1;
          return;
        }
        for (const result of runSession(inputs, withWeights(w))) {
          expect(result.events.some((e) => e.type === "keen")).toBe(false);
          expect(result.verdict.keen).toBe(false);
          expect(result.verdict.stage).toBeLessThan(5);
          expect(result.verdict.risk).toBeLessThan(70);
        }
      }),
      { numRuns: 300 },
    );
    expect(excluded / total, `${excluded} of ${total} sessions excluded`).toBeLessThanOrEqual(MAX_EXCLUDED_SHARE);
  });

  it("P08 · R8.8 the legit generator does produce LEGIT_MARKER matches", () => {
    const samples = fc.sample(legitSession(legitTextOf(LEGIT_FIXTURE_PHRASES)), 50);
    const hits = samples.flatMap((inputs) => inputs.flatMap((i) => matchWindow(i.window, FIXTURE_CONFIG)));
    expect(hits.some((s) => s.type === "LEGIT_MARKER")).toBe(true);
  });

  it("P08 · R8.8 holds against the bundled LEGIT_MARKER phrases and the bundled weights", () => {
    let total = 0;
    let excluded = 0;
    fc.assert(
      fc.property(legitSession(legitTextOf(BUNDLED_LEGIT_PHRASES)), (inputs) => {
        total += 1;
        if (!inputs.every((input) => isNeutral(input.window, ENGINE_CONFIG))) {
          excluded += 1;
          return;
        }
        for (const result of runSession(inputs, ENGINE_CONFIG)) {
          expect(result.events.some((e) => e.type === "keen")).toBe(false);
          expect(result.verdict.stage).toBeLessThan(5);
          expect(result.verdict.risk).toBeLessThan(70);
        }
      }),
      { numRuns: 300 },
    );
    expect(excluded / total, `${excluded} of ${total} sessions excluded`).toBeLessThanOrEqual(MAX_EXCLUDED_SHARE);
  });
});
