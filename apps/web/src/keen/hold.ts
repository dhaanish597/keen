// The only way to close the mourning card: a continuous hold of its action (P34).
export const HOLD_MS = 2_000;

export type HoldState = Readonly<{ pressedAt: number | null; done: boolean }>;
export type HoldEvent = Readonly<{ kind: "down" | "up" | "cancel" | "tick"; at: number }>;

const heldLongEnough = (state: HoldState, at: number): boolean =>
  state.pressedAt !== null && at - state.pressedAt >= HOLD_MS;

/**
 * `down` starts a press only when none is active (key repeat is ignored). A `tick` or `up` at
 * least 2,000 ms after `down` completes the hold. `up` or `cancel` earlier clears it. `done`
 * never turns false.
 */
export function holdStep(state: HoldState, event: HoldEvent): HoldState {
  if (state.done) return state;
  switch (event.kind) {
    case "down":
      return state.pressedAt === null ? { pressedAt: event.at, done: false } : state;
    case "tick":
      return heldLongEnough(state, event.at) ? { pressedAt: null, done: true } : state;
    case "up":
      return heldLongEnough(state, event.at) ? { pressedAt: null, done: true } : { pressedAt: null, done: false };
    case "cancel":
      return { pressedAt: null, done: false };
  }
}

/** 0 to 1, for the progress fill and the progress text. */
export function holdProgress(state: HoldState, now: number): number {
  if (state.done) return 1;
  if (state.pressedAt === null) return 0;
  return Math.min(1, Math.max(0, (now - state.pressedAt) / HOLD_MS));
}
