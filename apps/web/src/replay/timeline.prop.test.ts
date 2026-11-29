// P42 · R3.1, R3.4, R3.5: Replay emits every turn once, in order, never early.
import { fc, test } from "@fast-check/vitest";
import { expect } from "vitest";
import { initialTimeline, timelineStep, type TimelineEvent, type TimelineState } from "./timeline.ts";

const TURN_GAP_MS = 300;
const turnsArb = fc
  .array(fc.integer({ min: 0, max: 40 }), { minLength: 1, maxLength: 24 })
  .map((gaps) => gaps.reduce<{ t: number }[]>((acc, gap) => [...acc, { t: (acc.at(-1)?.t ?? 0) + gap }], []));
const eventArb = fc.oneof(
  fc.constant("play" as const), fc.constant("pause" as const), fc.constant("end" as const),
  fc.constant("tick" as const), fc.constant("tick" as const), fc.constant("turn_done" as const), fc.constant("turn_done" as const),
  fc.constant("block_on" as const), fc.constant("block_off" as const), fc.constant("speed1" as const), fc.constant("speed2" as const),
);
const streamArb = fc.array(fc.tuple(eventArb, fc.integer({ min: 0, max: 20_000 })), { minLength: 1, maxLength: 120 });

function toEvent(kind: string, wall: number): TimelineEvent {
  if (kind === "block_on" || kind === "block_off") return { kind: "block", on: kind === "block_on", wall };
  if (kind === "speed1" || kind === "speed2") return { kind: "speed", speed: kind === "speed1" ? 1 : 2 };
  return { kind: kind as "play" | "pause" | "end" | "tick" | "turn_done", wall };
}

test.prop([turnsArb, streamArb], { numRuns: 300 })("P42 · R3.1, R3.4, R3.5 turns come once, in order, never early", (turns, stream) => {
  let state: TimelineState = initialTimeline(turns);
  let wall = 0;
  const starts: number[] = [];
  let expectedNext = 0;
  for (const [kind, step] of stream) {
    wall += step;
    const before = state;
    const out = timelineStep(before, toEvent(kind, wall));
    state = out.state;
    // The clock never runs while paused, blocked or ended.
    if (!before.playing || before.blocked || before.ended) expect(state.clock).toBe(before.clock);
    expect(state.clock).toBeGreaterThanOrEqual(before.clock);
    if (out.emit === null) continue;
    expect(out.emit).toBe(expectedNext); // in order, no repeat, no skip
    expectedNext += 1;
    expect(before.speaking).toBe(false);
    expect(state.playing && !state.blocked && !state.ended).toBe(true);
    const i = out.emit;
    if (i > 0) {
      const gapMs = ((turns[i]?.t ?? 0) - (turns[i - 1]?.t ?? 0)) * 1000 / state.speed;
      expect(state.clock).toBeGreaterThanOrEqual((starts[i - 1] ?? 0) + gapMs);
      expect(state.clock).toBeGreaterThanOrEqual((before.prevEnd ?? Number.POSITIVE_INFINITY) + TURN_GAP_MS);
    }
    starts.push(state.clock);
  }
});
