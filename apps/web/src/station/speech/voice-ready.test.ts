import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VOICE_WAIT_MS, primeVoices, waitForVoices, type VoiceSource } from "./voice-ready.ts";

const VOICE = { name: "Veena", lang: "en-IN", localService: true } as SpeechSynthesisVoice;

/** Android Chrome: the first getVoices() is empty, the list fills later and `voiceschanged` fires. */
function androidSynth(initial: readonly SpeechSynthesisVoice[] = []) {
  let voices = initial;
  const target = new EventTarget();
  const getVoices = vi.fn(() => voices);
  const synth: VoiceSource = {
    getVoices,
    addEventListener: (type, listener) => target.addEventListener(type, listener),
    removeEventListener: (type, listener) => target.removeEventListener(type, listener),
  };
  const fill = (next: readonly SpeechSynthesisVoice[]): void => {
    voices = next;
    target.dispatchEvent(new Event("voiceschanged"));
  };
  return { synth, getVoices, fill };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("primeVoices", () => {
  it("asks for the voices once, so Android starts loading them", () => {
    const { synth, getVoices } = androidSynth();
    primeVoices(synth);
    expect(getVoices).toHaveBeenCalledTimes(1);
  });
  it("does nothing when the browser has no speech synthesis", () => {
    expect(() => primeVoices(null)).not.toThrow();
  });
});

describe("waitForVoices", () => {
  it("returns the list at once when it is already filled", async () => {
    const { synth, getVoices } = androidSynth([VOICE]);
    expect(await waitForVoices(synth)).toEqual([VOICE]);
    expect(getVoices).toHaveBeenCalledTimes(1);
  });
  it("returns an empty list at once when there is no synthesiser", async () => {
    expect(await waitForVoices(null)).toEqual([]);
  });
  it("waits for voiceschanged when the list is empty, then returns the filled list", async () => {
    const { synth, fill } = androidSynth();
    let result: readonly SpeechSynthesisVoice[] | null = null;
    void waitForVoices(synth).then((voices) => void (result = voices));
    await vi.advanceTimersByTimeAsync(400);
    expect(result).toBeNull();
    fill([VOICE]);
    await vi.advanceTimersByTimeAsync(0);
    expect(result).toEqual([VOICE]);
  });
  it("gives up after 1,500 ms with no event and returns what there is", async () => {
    const { synth } = androidSynth();
    let result: readonly SpeechSynthesisVoice[] | null = null;
    void waitForVoices(synth).then((voices) => void (result = voices));
    await vi.advanceTimersByTimeAsync(VOICE_WAIT_MS - 1);
    expect(result).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(result).toEqual([]);
    expect(VOICE_WAIT_MS).toBe(1_500);
  });
  it("stops listening and clears its timer once it has answered", async () => {
    const { synth, fill } = androidSynth();
    const removed = vi.spyOn(synth, "removeEventListener");
    const done = waitForVoices(synth);
    fill([VOICE]);
    await done;
    expect(removed).toHaveBeenCalledWith("voiceschanged", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });
});
