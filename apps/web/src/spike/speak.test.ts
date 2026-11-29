import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { speakOnce } from "./speak.ts";

function fakeSynth() {
  const spoken: SpeechSynthesisUtterance[] = [];
  const synth = {
    speaking: false,
    cancel: vi.fn(),
    speak: (u: SpeechSynthesisUtterance) => void spoken.push(u),
  };
  return { synth: synth as unknown as SpeechSynthesis, spoken, cancel: synth.cancel };
}
const utterance = () => ({ onstart: null, onend: null, onerror: null }) as unknown as SpeechSynthesisUtterance;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("speakOnce", () => {
  it("calls onDone once when the utterance ends", () => {
    const { synth, spoken } = fakeSynth();
    const onDone = vi.fn();
    const u = utterance();
    speakOnce(synth, u, { onDone, fallbackMs: 20_000 });
    expect(spoken).toEqual([u]);
    u.onend?.(new Event("end") as SpeechSynthesisEvent);
    vi.advanceTimersByTime(30_000);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith(null);
  });

  it("reports an error once even if end also fires", () => {
    const { synth } = fakeSynth();
    const onDone = vi.fn();
    const u = utterance();
    speakOnce(synth, u, { onDone, fallbackMs: 20_000 });
    u.onerror?.({ error: "synthesis-failed" } as SpeechSynthesisErrorEvent);
    u.onend?.(new Event("end") as SpeechSynthesisEvent);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith("synthesis-failed");
  });

  it("finishes through the fallback timer when the browser never fires end", () => {
    const { synth } = fakeSynth();
    const onDone = vi.fn();
    speakOnce(synth, utterance(), { onDone, fallbackMs: 20_000 });
    vi.advanceTimersByTime(20_000);
    expect(onDone).toHaveBeenCalledWith("no end event from speechSynthesis");
  });

  it("clears the queue first when something is already speaking", () => {
    const { synth, cancel } = fakeSynth();
    (synth as unknown as { speaking: boolean }).speaking = true;
    speakOnce(synth, utterance(), { onDone: vi.fn(), fallbackMs: 20_000 });
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
