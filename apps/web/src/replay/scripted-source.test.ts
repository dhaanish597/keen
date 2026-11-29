import type { DemoScript } from "@keen/engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecognizerEvent } from "../station/speech/recognizer.ts";
import type { CallerVoice, SpeakRequest } from "./caller-voice.ts";
import { createScriptedSource, type ShownTurn } from "./scripted-source.ts";

const script = {
  id: "demo-digital_arrest-en-01", family: "digital_arrest", lang: "en", script: "latin", label: "scam", review: "done",
  turns: [
    { speaker: "caller", text: "good afternoon this is the branch", t: 0 },
    { speaker: "user", text: "what parcel", t: 5 },
    { speaker: "caller", text: "stay on the call", t: 9 },
  ],
  stage_marks: [], money_turn: null,
  demo: { titleKey: "replay.script.digital_arrest_en", expected: { maxStage: 5, cutIn: true, keen: true } },
} as unknown as DemoScript;

function setup() {
  const events: RecognizerEvent[] = [];
  const spoken: SpeakRequest[] = [];
  const waiting: (() => void)[] = [];
  const voice: CallerVoice = {
    speak: (request) => (spoken.push(request), new Promise((resolve) => waiting.push(() => resolve({ spoken: request.speaker === "caller" })))),
    cancel: vi.fn(),
    hasVoice: () => true,
  };
  let wall = 1_000_000;
  const source = createScriptedSource({
    script, voice, now: () => wall, onEvent: (e) => events.push(e),
    every: (ms, fn) => { const id = setInterval(() => { wall += ms; fn(); }, ms); return () => clearInterval(id); },
  });
  const shown: ShownTurn[] = [];
  source.onTurn((turn) => shown.push(turn));
  const finish = async (): Promise<void> => { waiting.splice(0).forEach((resolve) => resolve()); await vi.advanceTimersByTimeAsync(0); };
  return { source, events, spoken, shown, finish, voice };
}
const finals = (events: readonly RecognizerEvent[]) => events.flatMap((e) => (e.type === "final" ? [e.text] : []));
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("scripted source", () => {
  it("emits nothing until it is started and played", async () => {
    const { source, events, shown } = setup();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(shown).toEqual([]);
    source.start("en-IN");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(shown).toEqual([]);
    expect(events).toEqual([]);
  });

  it("shows turn 0 on play, speaks a caller turn, then emits the text as a final with the time it ended", async () => {
    const { source, events, spoken, shown, finish } = setup();
    source.start("en-IN");
    source.play();
    await vi.advanceTimersByTimeAsync(100);
    expect(shown).toEqual([{ index: 0, speaker: "caller", text: "good afternoon this is the branch" }]);
    expect(spoken[0]).toMatchObject({ lang: "en", speed: 1, speaker: "caller" });
    expect(finals(events)).toEqual([]);
    await finish();
    expect(events.filter((e) => e.type === "final")).toEqual([{ type: "final", text: "good afternoon this is the branch", confidence: 1, at: expect.any(Number) }]);
  });

  it("emits a user turn as a final but asks the voice for text only", async () => {
    const { source, events, spoken, finish } = setup();
    source.start("en-IN");
    source.play();
    await vi.advanceTimersByTimeAsync(100);
    await finish();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(spoken[1]).toMatchObject({ speaker: "user", text: "what parcel" });
    await finish();
    expect(finals(events)).toContain("what parcel");
  });

  it("plays the turns once each, in order, and ends after the last", async () => {
    const { source, events, shown, finish } = setup();
    source.start("en-IN");
    source.play();
    for (let i = 0; i < 6; i += 1) {
      await vi.advanceTimersByTimeAsync(10_000);
      await finish();
    }
    expect(shown.map((t) => t.index)).toEqual([0, 1, 2]);
    expect(finals(events)).toHaveLength(3);
    expect(source.getState().ended).toBe(true);
  });

  it("blocks while the station speaks (pause) and goes on at resume, and also on an outside block", async () => {
    const { source, shown, finish } = setup();
    source.start("en-IN");
    source.play();
    await vi.advanceTimersByTimeAsync(100);
    await finish();
    source.pause();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(shown).toHaveLength(1);
    source.resume();
    source.block(true);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(shown).toHaveLength(1);
    source.block(false);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(shown).toHaveLength(2);
  });

  it("Pause and Play stop and resume the timeline; a speed change applies to the next turn", async () => {
    const { source, shown, finish } = setup();
    source.start("en-IN");
    source.play();
    await vi.advanceTimersByTimeAsync(100);
    await finish();
    source.pausePlayback();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(shown).toHaveLength(1);
    source.setSpeed(2);
    source.play();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(shown).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(shown).toHaveLength(2);
  });

  it("End stops the voice and emits nothing more; stop clears the timer", async () => {
    const { source, events, voice, finish } = setup();
    source.start("en-IN");
    source.play();
    await vi.advanceTimersByTimeAsync(100);
    source.end();
    expect(voice.cancel).toHaveBeenCalled();
    await finish();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(finals(events)).toEqual([]);
    expect(source.getState().ended).toBe(true);
    source.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("pause and resume before start do nothing, and stop is safe twice", () => {
    const { source } = setup();
    expect(() => { source.pause(); source.resume(); source.stop(); source.stop(); }).not.toThrow();
  });

  it("notifies subscribers about changes, not about every tick", async () => {
    const { source } = setup();
    const seen = vi.fn();
    source.subscribe(seen);
    source.start("en-IN");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(seen).not.toHaveBeenCalled();
    source.play();
    expect(seen).toHaveBeenCalled();
  });
});
