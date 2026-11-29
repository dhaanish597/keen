// P34 · R3.1, R3.2, R3.4, R7.3: the card closes only after a hold of at least 2,000 ms.
import fc from "fast-check";
import { describe, expect } from "vitest";
import { test } from "@fast-check/vitest";
import { HOLD_MS, holdStep, type HoldEvent, type HoldState } from "./hold.ts";

const IDLE: HoldState = { pressedAt: null, done: false };
const KINDS = ["down", "up", "cancel", "tick"] as const;

// Gaps cluster around the 2,000 ms boundary so that presses end just short of, on and over it.
const gap = fc.oneof(
  fc.constantFrom(0, 1, 50, 999, 1_000, 1_998, 1_999, 2_000, 2_001, 2_002, 5_000),
  fc.integer({ min: 0, max: 3_000 }),
);
const eventsArb: fc.Arbitrary<readonly HoldEvent[]> = fc
  .array(fc.record({ kind: fc.constantFrom(...KINDS), gap }), { maxLength: 40 })
  .map((items) => {
    let at = 0;
    return items.map(({ kind, gap: g }) => ({ kind, at: (at += g) }));
  });

/**
 * An independent statement of P34. A press runs from the first `down` while idle to the next
 * `up` or `cancel`. It counts when a `tick` or its closing `up` is observed at least 2,000 ms
 * after that `down`. The card closes exactly when some press counts.
 */
function somePressCounts(events: readonly HoldEvent[]): boolean {
  let downAt: number | null = null;
  for (const event of events) {
    if (downAt === null) {
      if (event.kind === "down") downAt = event.at;
      continue;
    }
    if ((event.kind === "tick" || event.kind === "up") && event.at - downAt >= HOLD_MS) return true;
    if (event.kind === "up" || event.kind === "cancel") downAt = null;
  }
  return false;
}

describe("P34 · R3.1, R3.2, R3.4, R7.3 hold to close", () => {
  test.prop([eventsArb], { numRuns: 1_000 })("done is true exactly when some press lasted 2,000 ms or more", (events) => {
    const end = events.reduce(holdStep, IDLE);
    expect(end.done).toBe(somePressCounts(events));
  });
  test.prop([eventsArb], { numRuns: 500 })("done never reverts along the way", (events) => {
    let state = IDLE;
    let wasDone = false;
    for (const event of events) {
      state = holdStep(state, event);
      if (wasDone) expect(state.done).toBe(true);
      wasDone = state.done;
    }
  });
  test.prop([eventsArb], { numRuns: 500 })("no event other than a press that lasted long enough closes the card", (events) => {
    const withoutLongPress = events.filter((event) => event.kind !== "tick" && event.kind !== "up");
    expect(withoutLongPress.reduce(holdStep, IDLE).done).toBe(false);
  });
  test.prop([fc.integer({ min: 0, max: 10_000 }), fc.integer({ min: 0, max: 4_000 })])(
    "a single press and its release closes only at 2,000 ms or more",
    (start, held) => {
      const press: readonly HoldEvent[] = [
        { kind: "down", at: start },
        { kind: "up", at: start + held },
      ];
      const end = press.reduce(holdStep, IDLE);
      expect(end.done).toBe(held >= HOLD_MS);
    },
  );
});
