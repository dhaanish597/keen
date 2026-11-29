import { describe, expect, it } from "vitest";
import { HOLD_MS, holdProgress, holdStep, type HoldEvent, type HoldState } from "./hold.ts";

const IDLE: HoldState = { pressedAt: null, done: false };
const run = (events: readonly HoldEvent[], from: HoldState = IDLE): HoldState => events.reduce(holdStep, from);
const ev = (kind: HoldEvent["kind"], at: number): HoldEvent => ({ kind, at });

describe("holdStep", () => {
  it("is 2,000 ms", () => {
    expect(HOLD_MS).toBe(2_000);
  });
  it("starts a press on down", () => {
    expect(holdStep(IDLE, ev("down", 100))).toEqual({ pressedAt: 100, done: false });
  });
  it.each([
    [1_999, false],
    [2_000, true],
    [2_001, true],
  ])("a tick %i ms after down gives done=%s", (ms, done) => {
    expect(run([ev("down", 100), ev("tick", 100 + ms)]).done).toBe(done);
  });
  it.each([
    [1_999, false],
    [2_000, true],
    [2_001, true],
  ])("an up %i ms after down gives done=%s", (ms, done) => {
    expect(run([ev("down", 100), ev("up", 100 + ms)]).done).toBe(done);
  });
  it("a short press ends with up and starts fresh the next time", () => {
    const s = run([ev("down", 0), ev("up", 500), ev("down", 600), ev("tick", 2_599)]);
    expect(s).toEqual({ pressedAt: 600, done: false });
    expect(run([ev("down", 0), ev("up", 500), ev("down", 600), ev("tick", 2_600)]).done).toBe(true);
  });
  it("ignores key repeat: a second down while pressed does not restart the hold", () => {
    expect(run([ev("down", 0), ev("down", 1_500), ev("tick", 2_000)]).done).toBe(true);
  });
  it("blur, pointer leave and cancel reset the hold", () => {
    const s = run([ev("down", 0), ev("tick", 1_900), ev("cancel", 1_950), ev("tick", 2_500)]);
    expect(s).toEqual(IDLE);
  });
  it("ticks and ups without a press do nothing", () => {
    expect(run([ev("tick", 5_000), ev("up", 6_000), ev("cancel", 7_000)])).toEqual(IDLE);
  });
  it("done never reverts, whatever comes after", () => {
    const done = run([ev("down", 0), ev("tick", 2_000)]);
    expect(done.done).toBe(true);
    expect(run([ev("cancel", 2_100), ev("down", 2_200), ev("up", 2_300), ev("tick", 9_999)], done).done).toBe(true);
  });
  it("does not mutate the previous state", () => {
    const before = { ...IDLE };
    holdStep(before, ev("down", 1));
    expect(before).toEqual(IDLE);
  });
});

describe("holdProgress", () => {
  it("is 0 when idle, grows linearly while pressed, and is 1 when done", () => {
    expect(holdProgress(IDLE, 500)).toBe(0);
    expect(holdProgress({ pressedAt: 1_000, done: false }, 2_000)).toBe(0.5);
    expect(holdProgress({ pressedAt: 1_000, done: false }, 9_000)).toBe(1);
    expect(holdProgress({ pressedAt: null, done: true }, 0)).toBe(1);
  });
  it("never goes below 0 if the clock is behind the press", () => {
    expect(holdProgress({ pressedAt: 1_000, done: false }, 500)).toBe(0);
  });
});
