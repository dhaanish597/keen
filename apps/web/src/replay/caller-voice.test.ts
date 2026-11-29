import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SPEECH_FALLBACK_MS } from "../station/config.ts";
import { createCallerVoice, textOnlyMs, type CallerVoiceDeps } from "./caller-voice.ts";

type FakeUtterance = { text: string; lang: string; rate: number; voice: unknown; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };
const voice = (name: string, lang: string) => ({ name, lang, localService: true });

function setup(over: Partial<CallerVoiceDeps> & { voices?: readonly ReturnType<typeof voice>[] } = {}) {
  const spoken: FakeUtterance[] = [];
  const synth = {
    speaking: false, cancel: vi.fn(), getVoices: () => over.voices ?? [voice("Veena", "en-IN"), voice("Lekha", "hi-IN")],
    speak: (u: FakeUtterance) => void spoken.push(u),
  };
  const deps: CallerVoiceDeps = {
    synth: synth as unknown as SpeechSynthesis,
    makeUtterance: (text, lang, v, rate) => ({ text, lang, rate, voice: v, onend: null, onerror: null }) as unknown as SpeechSynthesisUtterance,
    sound: () => "full",
    ...over,
  };
  return { voice: createCallerVoice(deps), spoken, synth };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("caller voice", () => {
  it("speaks a caller turn with the voice for the script language, at rate 1.0 and 1.5", async () => {
    const { voice: v, spoken } = setup();
    const first = v.speak({ text: "hello there", lang: "en", speed: 1, speaker: "caller" });
    expect(spoken[0]).toMatchObject({ text: "hello there", lang: "en-IN", rate: 1 });
    expect((spoken[0]?.voice as { name: string }).name).toBe("Veena");
    spoken[0]?.onend?.();
    await expect(first).resolves.toEqual({ spoken: true });
    const second = v.speak({ text: "namaste", lang: "hi", speed: 2, speaker: "caller" });
    expect(spoken[1]).toMatchObject({ lang: "hi-IN", rate: 1.5 });
    spoken[1]?.onend?.();
    await second;
  });

  it("shows a user turn as text only, for 0.4 s a word divided by the speed", async () => {
    const { voice: v, spoken } = setup();
    let done = false;
    void v.speak({ text: "I am very frightened", lang: "en", speed: 2, speaker: "user" }).then((r) => { done = !r.spoken; });
    expect(spoken).toEqual([]);
    await vi.advanceTimersByTimeAsync(textOnlyMs("I am very frightened", 2) - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
    expect(textOnlyMs("one two three four five", 1)).toBe(2_000);
    expect(textOnlyMs("one two three four five", 2)).toBe(1_000);
  });

  it("falls back to text only when Sound is Off, when no voice fits, or when there is no synthesis", async () => {
    const off = setup({ sound: () => "off" });
    const a = off.voice.speak({ text: "one two", lang: "en", speed: 1, speaker: "caller" });
    await vi.advanceTimersByTimeAsync(800);
    await expect(a).resolves.toEqual({ spoken: false });
    expect(off.spoken).toEqual([]);
    const none = setup({ voices: [voice("Veena", "en-IN")] });
    const b = none.voice.speak({ text: "vanakkam nandri", lang: "ta", speed: 1, speaker: "caller" });
    await vi.advanceTimersByTimeAsync(800);
    await expect(b).resolves.toEqual({ spoken: false });
    expect(none.voice.hasVoice("ta")).toBe(false);
    expect(none.voice.hasVoice("en")).toBe(true);
    const bare = setup({ synth: null });
    const c = bare.voice.speak({ text: "one", lang: "en", speed: 1, speaker: "caller" });
    await vi.advanceTimersByTimeAsync(400);
    await expect(c).resolves.toEqual({ spoken: false });
    expect(bare.voice.hasVoice("en")).toBe(false);
  });

  it("resolves once after 20 s when the browser never ends the utterance, and once only", async () => {
    const { voice: v, spoken } = setup();
    let count = 0;
    void v.speak({ text: "stuck", lang: "en", speed: 1, speaker: "caller" }).then(() => (count += 1));
    await vi.advanceTimersByTimeAsync(SPEECH_FALLBACK_MS - 1);
    expect(count).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(count).toBe(1);
    spoken[0]?.onend?.();
    spoken[0]?.onerror?.({ error: "late" });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(count).toBe(1);
  });

  it("resolves on an error from the browser", async () => {
    const { voice: v, spoken } = setup();
    const p = v.speak({ text: "oops", lang: "en", speed: 1, speaker: "caller" });
    spoken[0]?.onerror?.({ error: "synthesis-failed" });
    await expect(p).resolves.toEqual({ spoken: true });
  });

  it("cancel stops speech and resolves the turn", async () => {
    const { voice: v, synth } = setup();
    const p = v.speak({ text: "going", lang: "en", speed: 1, speaker: "caller" });
    v.cancel();
    expect(synth.cancel).toHaveBeenCalled();
    await expect(p).resolves.toEqual({ spoken: true });
  });
});
