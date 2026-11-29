import { describe, expect, it } from "vitest";
import { keenSpec } from "../audio/sounds.ts";
import { initialKeenState, seanceKeenStep, type SeanceKeenEvent, type SeanceKeenState } from "./seance-keen.ts";
const SID = "abcdefghijklmnop";
const run = (events: readonly SeanceKeenEvent[], sound: "calm" | "full" | "off" = "full") => {
  let state: SeanceKeenState = initialKeenState(SID);
  const plays: unknown[] = [];
  for (const e of events) {
    const out = seanceKeenStep(state, e, sound);
    state = out.state;
    if (out.play !== null) plays.push(out.play);
  }
  return { state, plays };
};
describe("seanceKeenStep (the-keen R1.3, R7.1, R7.5)", () => {
  it("starts closed and silent", () => {
    expect(initialKeenState(SID)).toEqual({ sessionId: SID, fired: false, open: false, soundPending: false, audioUnlocked: false });
  });
  it("the first trigger opens the card and plays once when audio is unlocked", () => {
    const { state, plays } = run([{ kind: "audio_unlocked" }, { kind: "trigger" }, { kind: "trigger" }]);
    expect(plays).toEqual([keenSpec("full")]);
    expect(state).toMatchObject({ fired: true, open: true, soundPending: false });
  });
  it("with locked audio it opens, notes the sound is pending, and plays on the next tap while open", () => {
    const first = run([{ kind: "trigger" }]);
    expect(first.plays).toEqual([]);
    expect(first.state).toMatchObject({ open: true, soundPending: true });
    const second = run([{ kind: "trigger" }, { kind: "audio_unlocked" }, { kind: "audio_unlocked" }]);
    expect(second.plays).toEqual([keenSpec("full")]);
    expect(second.state.soundPending).toBe(false);
  });
  it("does not play after the card was closed, and a later trigger does not reopen it", () => {
    const { state, plays } = run([{ kind: "trigger" }, { kind: "closed" }, { kind: "audio_unlocked" }, { kind: "trigger" }]);
    expect(plays).toEqual([]);
    expect(state).toMatchObject({ fired: true, open: false, soundPending: false });
  });
  it("a calm setting plays the calm spec and Off plays nothing and has no pending note", () => {
    expect(run([{ kind: "audio_unlocked" }, { kind: "trigger" }], "calm").plays).toEqual([keenSpec("calm")]);
    const off = run([{ kind: "trigger" }], "off");
    expect(off.plays).toEqual([]);
    expect(off.state).toMatchObject({ open: true, soundPending: false });
  });
  it("audio unlocking before any trigger plays nothing", () => {
    expect(run([{ kind: "audio_unlocked" }]).plays).toEqual([]);
  });
});
