import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { EngineEvent, SessionState } from "../../src/api.ts";
import { initialState } from "../../src/step.ts";
import { session } from "./arbitraries.ts";
import { runSession, SESSION_ID } from "./session-helpers.ts";

const EVENT_ORDER = ["cut_in", "taar", "keen"] as const;
type Kind = (typeof EVENT_ORDER)[number];

const fired = fc.record({ cut_in: fc.boolean(), taar: fc.boolean(), keen: fc.boolean() });

function count(events: readonly EngineEvent[], type: Kind): number {
  return events.filter((e) => e.type === type).length;
}

describe("P22 · R8.6 each threshold event fires at most once per session", () => {
  it("P22 · R8.6 at most once, exactly once when the threshold held and the event was unfired, in order", () => {
    fc.assert(
      fc.property(session, fired, (inputs, restored) => {
        const start: SessionState = { ...initialState(SESSION_ID), fired: restored };
        const results = runSession(inputs, undefined, start);
        const all = results.flatMap((r) => r.events);
        const held = {
          cut_in: results.some((r) => r.verdict.cutIn),
          taar: results.some((r) => r.verdict.cutIn),
          keen: results.some((r) => r.verdict.keen),
        };
        for (const type of EVENT_ORDER) {
          expect(count(all, type)).toBe(held[type] && !restored[type] ? 1 : 0);
        }
        // The final state records exactly what has fired.
        const last = results.at(-1)?.state.fired;
        for (const type of EVENT_ORDER) expect(last?.[type]).toBe(restored[type] || held[type]);
        // Within one step the order is cut_in, taar, keen.
        for (const result of results) {
          const order = result.events.map((e) => EVENT_ORDER.indexOf(e.type));
          expect(order).toEqual([...order].sort((a, b) => a - b));
        }
      }),
      { numRuns: 300 },
    );
  });

  it("P22 · R8.5 a jump straight to stage 5 emits all three events in one step", () => {
    const results = runSession([
      { now: 1, lang: "en", candidates: [], window: [{ id: "u1", t: 0, text: "read me the otp" }] },
      { now: 2, lang: "en", candidates: [], window: [{ id: "u1", t: 1, text: "read me the otp" }] },
    ]);
    expect(results[0]?.events.map((e) => e.type)).toEqual(["cut_in", "taar", "keen"]);
    expect(results[1]?.events).toEqual([]);
  });

  it("P22 · R8.6 events carry one id per type for the whole session", () => {
    fc.assert(
      fc.property(session, (inputs) => {
        const ids = runSession(inputs).flatMap((r) => r.events.map((e) => e.id));
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) expect(id.startsWith(`${SESSION_ID}-`)).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});
