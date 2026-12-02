import { describe, expect, it } from "vitest";
import type { EngineEvent, Verdict } from "@keen/engine";
import { INITIAL_STATION, stationStep, type StationEffect, type StationEvent, type StationState } from "./station-step.ts";
const verdict = (stage: Verdict["stage"], risk = 10): Verdict => ({ stage, risk, cutIn: stage >= 3, keen: stage >= 5, explanation: ["none"] as never, signals: [] });
const ev = (type: EngineEvent["type"], stage: EngineEvent["stage"] = 3): EngineEvent => ({ type, id: `s-${type}`, at: 0, stage, risk: 60 });
const verdictEvent = (stage: Verdict["stage"], events: readonly EngineEvent[] = []): StationEvent => ({ kind: "verdict", verdict: verdict(stage), events });
function run(events: readonly (readonly [StationEvent, number])[], start: StationState = INITIAL_STATION) {
  let state = start;
  const effects: StationEffect[] = [];
  for (const [event, now] of events) {
    const out = stationStep(state, event, now);
    state = out.state;
    effects.push(...out.effects);
  }
  return { state, effects };
}
const speaks = (effects: readonly StationEffect[]) => effects.flatMap((e) => (e.kind === "speak" ? [e.job] : []));
const session = (guardians: number): StationEvent => ({ kind: "session", sessionId: "abcdefghijklmnop", guardians });
describe("stationStep: meter", () => {
  it("keeps the highest stage and persists each change", () => {
    const { state, effects } = run([[verdictEvent(2), 0], [verdictEvent(1), 1], [verdictEvent(4), 2]]);
    expect(state.displayedStage).toBe(4);
    expect(effects.filter((e) => e.kind === "persist")).toHaveLength(2);
  });
  it("a restored snapshot shows no meter while idle, and gives its stage to its own session, which never goes below it", () => {
    const snapshot = { sessionId: "abcdefghijklmnop", displayedStage: 3 as const, cutIn: "spoken" as const, keen: { fired: false, closed: false } };
    expect(run([[{ kind: "restore", snapshot }, 0]]).state.displayedStage).toBe(0);
    const { state } = run([[{ kind: "restore", snapshot }, 0], [session(0), 1], [verdictEvent(1), 2]]);
    expect(state.displayedStage).toBe(3);
  });
});
describe("stationStep: cut-in", () => {
  it("speaks at once, listening line, when nobody is reachable", () => {
    const { effects } = run([[session(0), 0], [verdictEvent(3, [ev("cut_in")]), 10]]);
    expect(speaks(effects)).toEqual([{ kind: "cut_in", key: "cutin.listening" }]);
    expect(effects.map((e) => e.kind)).toContain("pause_recognition");
  });
  it("waits up to 3 s for a guardian, then speaks the listening line", () => {
    const first = run([[session(1), 0], [verdictEvent(3, [ev("cut_in")]), 1_000], [{ kind: "tick" }, 3_999]]);
    expect(speaks(first.effects)).toEqual([]);
    expect(first.state.cutIn.status).toBe("waiting");
    const timed = run([[{ kind: "tick" }, 4_000]], first.state);
    expect(speaks(timed.effects)).toEqual([{ kind: "cut_in", key: "cutin.listening" }]);
  });
  it("speaks the alerted line when the guardian is notified while waiting", () => {
    const { effects } = run([[session(1), 0], [verdictEvent(3, [ev("cut_in")]), 1_000], [{ kind: "notified" }, 1_500]]);
    expect(speaks(effects)).toEqual([{ kind: "cut_in", key: "cutin.alerted" }]);
  });
  it("says family was alerted as text only when the notification comes after the listening line", () => {
    const { effects, state } = run([[session(0), 0], [verdictEvent(3, [ev("cut_in")]), 10], [{ kind: "speech_done" }, 20], [{ kind: "notified" }, 30]]);
    expect(speaks(effects)).toHaveLength(1);
    expect(effects).toContainEqual({ kind: "announce", key: "station.family.alerted" });
    expect(state.cutIn.status).toBe("shown");
  });
  it("ignores a second cut_in and a restored non-idle status", () => {
    const again = run([[session(0), 0], [verdictEvent(3, [ev("cut_in")]), 1], [{ kind: "speech_done" }, 2], [verdictEvent(4, [ev("cut_in")]), 3]]);
    expect(speaks(again.effects)).toHaveLength(1);
    const snapshot = { sessionId: null, displayedStage: 3 as const, cutIn: "waiting" as const, keen: { fired: false, closed: false } };
    const restored = run([[{ kind: "restore", snapshot }, 0], [verdictEvent(3, [ev("cut_in")]), 1], [{ kind: "tick" }, 99_999]]);
    expect(speaks(restored.effects)).toEqual([]);
  });
});
describe("stationStep: speech queue", () => {
  it("speaks one thing at a time, pauses first and resumes after the last", () => {
    const { effects } = run([
      [session(0), 0],
      [verdictEvent(3, [ev("cut_in")]), 1],
      [{ kind: "presence", reachable: 1, joined: true }, 2],
      [{ kind: "speech_done" }, 3],
      [{ kind: "speech_done" }, 4],
      [{ kind: "speech_done" }, 5],
    ]);
    expect(effects.map((e) => (e.kind === "speak" ? `speak:${e.job.kind}` : e.kind)).filter((k) => k !== "persist" && k !== "announce"))
      .toEqual(["pause_recognition", "speak:cut_in", "speak:tone", "resume_recognition"]);
  });
  it("does not pause for the intrusion tone alone", () => {
    const { effects, state } = run([[session(1), 0], [{ kind: "presence", reachable: 1, joined: true }, 1]]);
    expect(effects.map((e) => e.kind)).not.toContain("pause_recognition");
    expect(effects).toContainEqual({ kind: "announce", key: "station.family.joined" });
    expect(state.speaking).toEqual({ kind: "tone", key: "intrusion" });
  });
});
describe("stationStep: hang up request", () => {
  it("acks every request, opens one prompt and speaks its title once", () => {
    const { state, effects } = run([[{ kind: "hangup_request", id: "r1" }, 0], [{ kind: "hangup_request", id: "r2" }, 1]]);
    expect(effects.filter((e) => e.kind === "send_ack")).toEqual([{ kind: "send_ack", ref: "r1" }, { kind: "send_ack", ref: "r2" }]);
    expect(speaks(effects)).toEqual([{ kind: "hangup", key: "hangup.prompt.title" }]);
    expect(state.hangupPrompt).toBe(true);
  });
  it("shows the prompt again after it was dismissed", () => {
    const { effects } = run([[{ kind: "hangup_request", id: "r1" }, 0], [{ kind: "speech_done" }, 1], [{ kind: "hangup_dismissed" }, 2], [{ kind: "hangup_request", id: "r3" }, 3]]);
    expect(speaks(effects)).toHaveLength(2);
  });
  it("changes the keen card instead of opening a second dialog", () => {
    const { state, effects } = run([[verdictEvent(5, [ev("keen", 5)]), 0], [{ kind: "hangup_request", id: "r1" }, 1], [{ kind: "speech_done" }, 2]]);
    expect(state.hangupPrompt).toBe(false);
    expect(state.keenHangup).toBe(true);
    expect(speaks(effects).map((j) => j.kind)).toEqual(["keen", "hangup"]);
  });
});
describe("stationStep: keen", () => {
  it("starts the sequence once and opens the card, then closes only on keen_closed", () => {
    const first = run([[verdictEvent(5, [ev("keen", 5)]), 0], [verdictEvent(5, [ev("keen", 5)]), 1]]);
    expect(speaks(first.effects)).toEqual([{ kind: "keen", key: "keen" }]);
    expect(first.state.keen).toEqual({ fired: true, closed: false });
    expect(run([[{ kind: "keen_closed" }, 2]], first.state).state.keen).toEqual({ fired: true, closed: true });
  });
  it("reopens the card after a reload without sound", () => {
    const snapshot = { sessionId: null, displayedStage: 5 as const, cutIn: "spoken" as const, keen: { fired: true, closed: false } };
    const { state, effects } = run([[{ kind: "restore", snapshot }, 0], [verdictEvent(5, [ev("keen", 5)]), 1]]);
    expect(state.keen).toEqual({ fired: true, closed: false });
    expect(speaks(effects)).toEqual([]);
  });
});
describe("stationStep: the rest", () => {
  it("tracks degraded and offline speech, and clears everything on end", () => {
    const { state, effects } = run([[{ kind: "analyze", degraded: true }, 0], [{ kind: "speech_network", down: true }, 1], [verdictEvent(2), 2], [{ kind: "end" }, 3]]);
    expect(state).toEqual(INITIAL_STATION);
    expect(effects.at(-1)).toEqual({ kind: "clear_persist" });
  });
  it("shows degraded and offline while they hold", () => {
    const { state } = run([[{ kind: "analyze", degraded: true }, 0], [{ kind: "speech_network", down: true }, 1]]);
    expect(state).toMatchObject({ degraded: true, offlineSpeech: true });
  });
});

describe("stationStep: a cut-in that was only shown as text (bugfix-android-device, bug 1)", () => {
  const cutIn = [[session(0), 0], [verdictEvent(3, [ev("cut_in")]), 10]] as const;
  it("is not spoken: speech_done with source text marks the cut-in as text and persists it", () => {
    const { state, effects } = run([...cutIn, [{ kind: "speech_done", source: "text" }, 20]]);
    expect(state.cutIn).toEqual({ status: "text", waitUntil: null, line: "cutin.listening" });
    expect(effects.filter((e) => e.kind === "persist").at(-1)).toMatchObject({ snapshot: { cutIn: "text" } });
  });
  it("stays spoken for a voice or clip line, and when the runtime reports no source", () => {
    for (const source of ["tts", "operator", "family", undefined] as const) {
      const done: StationEvent = source === undefined ? { kind: "speech_done" } : { kind: "speech_done", source };
      expect(run([...cutIn, [done, 20]]).state.cutIn.status).toBe("spoken");
    }
  });
  it("only changes the cut-in for a cut-in job: a text hang-up prompt does not touch it", () => {
    const { state } = run([...cutIn, [{ kind: "speech_done" }, 20], [{ kind: "hangup_request", id: "r1" }, 30], [{ kind: "speech_done", source: "text" }, 40]]);
    expect(state.cutIn.status).toBe("spoken");
  });
  it("turns a status that went to shown while the line was still being resolved into text as well", () => {
    const { state } = run([...cutIn, [{ kind: "notified" }, 15], [{ kind: "speech_done", source: "text" }, 20]]);
    expect(state.cutIn.status).toBe("text");
  });
  it("still announces the family when they are notified later, and never speaks the cut-in twice", () => {
    const { state, effects } = run([...cutIn, [{ kind: "speech_done", source: "text" }, 20], [{ kind: "notified" }, 30], [verdictEvent(4, [ev("cut_in")]), 40]]);
    expect(effects).toContainEqual({ kind: "announce", key: "station.family.alerted" });
    expect(state.cutIn.status).toBe("text");
    expect(speaks(effects).filter((job) => job.kind === "cut_in")).toHaveLength(1);
  });
});
