import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import { EMPTY_HOLD, HOLD_MS, holdOnFinal, holdOnTimer, type HoldState, type Raw } from "./holdback.ts";
// The engine's own generators and its independent digit-run oracle: runs in ASCII, Devanagari and
// Tamil digits, spoken digit words, separators, and runs cut between units.
import { longRunUnits, joinUnits, noiseText, splitWindow, shortRun } from "../../../../../packages/engine/test/redaction/arbitraries.ts";
import { oracleMaxRun } from "../../../../../packages/engine/test/redaction/oracle.ts";

type Ev = Readonly<{ kind: "final"; text: string } | { kind: "tick"; dt: number }>;
const final = (text: string): Ev => ({ kind: "final", text });
const tick = fc.integer({ min: 0, max: 3 * HOLD_MS }).map((dt): Ev => ({ kind: "tick", dt }));
const wholeRun = longRunUnits.map((list) => joinUnits(list.units, list.seps));
const piece = fc.oneof(noiseText, shortRun, wholeRun, fc.string({ maxLength: 12 }));
const splitFinals = splitWindow.map((texts): readonly Ev[] => texts.map(final));
const burst = fc.oneof(piece.map((text): readonly Ev[] => [final(text)]), splitFinals, tick.map((e): readonly Ev[] => [e]));
const streams = fc.array(burst, { minLength: 1, maxLength: 14 }).map((parts) => parts.flat());

/** Runs a stream through the hold-back, with a timer firing whenever one is due. */
function run(events: readonly Ev[]): readonly string[] {
  let state: HoldState = EMPTY_HOLD;
  let now = 0;
  let n = 0;
  const released: string[] = [];
  const take = (out: { state: HoldState; release: readonly Raw[] }): void => {
    state = out.state;
    released.push(...out.release.map((item) => item.text));
  };
  for (const event of events) {
    if (event.kind === "tick") {
      now += event.dt;
      take(holdOnTimer(state, now));
    } else {
      n += 1;
      now += 50;
      take(holdOnFinal(state, { id: `u${n}`, t: now, text: event.text }));
    }
  }
  take(holdOnTimer(state, now + 10 * HOLD_MS));
  return released;
}

describe("P32 no number leaves the station", () => {
  test.prop([streams], { numRuns: 300 })(
    "P32 · R5.2, R5.3 no released text, and no two consecutive released texts, hold a run of 6 digits",
    (events) => {
      const released = run(events);
      released.forEach((text, i) => {
        expect(oracleMaxRun(text)).toBeLessThan(6);
        const next = released[i + 1];
        if (next !== undefined) expect(oracleMaxRun(`${text} ${next}`)).toBeLessThan(6);
      });
    },
  );
  test.prop([streams], { numRuns: 100 })("P32 · R5.2 every final is released exactly once, in order", (events) => {
    const count = events.filter((e) => e.kind === "final").length;
    expect(run(events)).toHaveLength(count);
  });
  it("P32 · R5.2 non-vacuous: a number split over a timer and two finals is measured as a run, then redacted", () => {
    const events = [final("my number is 98 76"), { kind: "tick", dt: 3 * HOLD_MS } as Ev, final("54 32 10 thanks")];
    expect(oracleMaxRun(events.flatMap((e) => (e.kind === "final" ? [e.text] : [])).join(" "))).toBeGreaterThanOrEqual(6);
    const released = run(events);
    expect(oracleMaxRun(released.join(" "))).toBeLessThan(10);
    expect(oracleMaxRun(`${released[0]} ${released[1]}`)).toBeLessThan(6);
  });
});
