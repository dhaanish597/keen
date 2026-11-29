import { describe, expect, it } from "vitest";
import { dueAt, initialTimeline, timelineStep, type TimelineEvent, type TimelineState } from "./timeline.ts";

const TURNS = [{ t: 0 }, { t: 10 }, { t: 12 }, { t: 30 }];

type Run = Readonly<{ state: TimelineState; emitted: readonly number[] }>;
function run(events: readonly TimelineEvent[], from: TimelineState = initialTimeline(TURNS)): Run {
  let state = from;
  const emitted: number[] = [];
  for (const event of events) {
    const out = timelineStep(state, event);
    state = out.state;
    if (out.emit !== null) emitted.push(out.emit);
  }
  return { state, emitted };
}
const play = (wall: number): TimelineEvent => ({ kind: "play", wall });
const tick = (wall: number): TimelineEvent => ({ kind: "tick", wall });
const done = (wall: number): TimelineEvent => ({ kind: "turn_done", wall });

describe("timelineStep", () => {
  it("emits turn 0 on play and nothing before play", () => {
    expect(run([tick(0), tick(500)]).emitted).toEqual([]);
    expect(run([play(1_000)]).emitted).toEqual([0]);
  });

  it("starts turn i after the gap of the script, at 1x", () => {
    const events = [play(0), done(500), tick(9_999)];
    expect(run(events).emitted).toEqual([0]);
    expect(run([...events, tick(10_000)]).emitted).toEqual([0, 1]);
  });

  it("halves the gap at 2x and applies a speed change to the next turn", () => {
    const fast = run([{ kind: "speed", speed: 2 }, play(0), done(100), tick(4_999)]);
    expect(fast.emitted).toEqual([0]);
    expect(run([{ kind: "speed", speed: 2 }, play(0), done(100), tick(5_000)]).emitted).toEqual([0, 1]);
    const changed = run([play(0), done(100), tick(4_000), { kind: "speed", speed: 2 }, tick(5_000)]);
    expect(changed.emitted).toEqual([0, 1]);
  });

  it("waits 300 ms after the speech when the speech is longer than the gap", () => {
    // Turn 1 is due at 10 s, but turn 0 only finishes at 12 s: turn 1 starts at 12.3 s.
    const events = [play(0), tick(10_000), done(12_000), tick(12_299)];
    expect(run(events).emitted).toEqual([0]);
    expect(run([...events, tick(12_300)]).emitted).toEqual([0, 1]);
  });

  it("does not start a turn while the previous one is still speaking", () => {
    expect(run([play(0), tick(60_000)]).emitted).toEqual([0]);
  });

  it("stops the clock while paused and goes on from where it was", () => {
    const paused = run([play(0), done(100), tick(4_000), { kind: "pause", wall: 4_000 }, tick(30_000), play(30_000), tick(35_999)]);
    expect(paused.emitted).toEqual([0]);
    expect(paused.state.clock).toBe(9_999);
    expect(run([play(0), done(100), tick(4_000), { kind: "pause", wall: 4_000 }, tick(30_000), play(30_000), tick(36_000)]).emitted).toEqual([0, 1]);
  });

  it("stops the clock while blocked, even when a turn is due", () => {
    const events: TimelineEvent[] = [play(0), done(100), { kind: "block", on: true, wall: 5_000 }, tick(50_000)];
    expect(run(events).emitted).toEqual([0]);
    const resumed = run([...events, { kind: "block", on: false, wall: 50_000 }, tick(55_000)]);
    expect(resumed.emitted).toEqual([0, 1]);
  });

  it("emits nothing after End, and ends by itself after the last turn", () => {
    expect(run([play(0), { kind: "end", wall: 10 }, tick(99_000)]).emitted).toEqual([0]);
    const all = run([
      play(0), done(100), tick(10_000), done(10_100), tick(25_000), done(25_100), tick(70_000), done(70_100),
    ]);
    expect(all.emitted).toEqual([0, 1, 2, 3]);
    expect(all.state.ended).toBe(true);
    expect(run([...[play(0)], { kind: "end", wall: 1 }, play(5)]).state.playing).toBe(false);
  });

  it("ignores a turn_done when nothing is speaking", () => {
    expect(run([play(0), done(10), done(20)]).state.prevEnd).toBe(10);
  });

  it("reports when the next turn is due", () => {
    expect(dueAt(initialTimeline(TURNS))).toBe(0);
    const s = run([play(0), done(500)]).state;
    expect(dueAt(s)).toBe(10_000);
    expect(dueAt(run([play(0)]).state)).toBeNull();
  });
});
