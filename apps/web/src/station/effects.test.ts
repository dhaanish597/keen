// The browser effects with Android's voice list: empty on the first call, filled after `voiceschanged`
// (bugfix-android-device, bug 1).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBrowserEffects, type BrowserEffectsDeps } from "./effects.ts";
import { EMPTY_MANIFEST } from "./lines.ts";

const VOICE = { name: "Veena", lang: "en-IN", localService: true } as SpeechSynthesisVoice;

class FakeUtterance {
  readonly text: string;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  voice: SpeechSynthesisVoice | null = null;
  lang = "";
  constructor(text: string) {
    this.text = text;
  }
}

function androidSynth() {
  let voices: readonly SpeechSynthesisVoice[] = [];
  const target = new EventTarget();
  const spoken: FakeUtterance[] = [];
  const synth = {
    speaking: false,
    cancel: vi.fn(),
    getVoices: vi.fn(() => voices),
    speak: vi.fn((utterance: FakeUtterance) => void spoken.push(utterance)),
    addEventListener: (type: string, listener: EventListener) => target.addEventListener(type, listener),
    removeEventListener: (type: string, listener: EventListener) => target.removeEventListener(type, listener),
  };
  const fill = (next: readonly SpeechSynthesisVoice[]): void => {
    voices = next;
    target.dispatchEvent(new Event("voiceschanged"));
  };
  return { synth: synth as unknown as SpeechSynthesis, raw: synth, spoken, fill };
}

function effectsFor(synth: SpeechSynthesis | null, manifest = EMPTY_MANIFEST) {
  const calls: string[] = [];
  const deps: BrowserEffectsDeps = {
    recognition: { pause: () => void calls.push("pause"), resume: () => void calls.push("resume") },
    lang: () => "en", sound: () => "off", text: (key) => `text of ${key}`, manifest: () => manifest,
    hub: () => null, store: () => null, fetchFn: vi.fn() as unknown as typeof fetch, synth, now: () => 1_000,
    onSpeaking: () => undefined, vibrate: null,
  };
  return { effects: createBrowserEffects(deps), calls };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a cut-in line on a phone whose voices load late", () => {
  it("waits for voiceschanged, then speaks the line with the voice", async () => {
    const { synth, raw, spoken, fill } = androidSynth();
    const { effects } = effectsFor(synth);
    const done = effects.speak({ kind: "cut_in", key: "cutin.listening" });
    await vi.advanceTimersByTimeAsync(300);
    expect(raw.speak).not.toHaveBeenCalled();
    fill([VOICE]);
    await vi.advanceTimersByTimeAsync(0);
    expect(raw.speak).toHaveBeenCalledTimes(1);
    expect(spoken[0]?.text).toBe("text of cutin.listening");
    expect(spoken[0]?.voice).toBe(VOICE);
    spoken[0]?.onend?.();
    expect(await done).toBe("tts");
  });

  it("gives up after 1,500 ms with no event and shows the line as text: nothing is spoken", async () => {
    const { synth, raw } = androidSynth();
    const { effects } = effectsFor(synth);
    let finished: string | void | null = null;
    void effects.speak({ kind: "cut_in", key: "cutin.listening" }).then((source) => void (finished = source));
    await vi.advanceTimersByTimeAsync(1_499);
    expect(finished).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(finished).toBe("text");
    expect(raw.speak).not.toHaveBeenCalled();
  });

  it("does not wait at all when the voices are already there", async () => {
    const { synth, raw, spoken, fill } = androidSynth();
    fill([VOICE]);
    const { effects } = effectsFor(synth);
    const done = effects.speak({ kind: "cut_in", key: "cutin.listening" });
    await vi.advanceTimersByTimeAsync(0);
    expect(raw.speak).toHaveBeenCalledTimes(1);
    spoken[0]?.onend?.();
    await done;
  });

  it("an operator clip comes first and does not wait for voices", async () => {
    const { synth, raw } = androidSynth();
    const { effects } = effectsFor(synth, { en: ["cutin.listening"], hi: [], ta: [] });
    let finished: string | void | null = null;
    void effects.speak({ kind: "cut_in", key: "cutin.listening" }).then((source) => void (finished = source));
    await vi.advanceTimersByTimeAsync(0);
    expect(raw.getVoices).not.toHaveBeenCalled();
    expect(raw.speak).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(finished).toBe("operator");
  });

  it("does not wait when the browser has no speech synthesis", async () => {
    const { effects } = effectsFor(null);
    expect(await effects.speak({ kind: "cut_in", key: "cutin.listening" })).toBe("text");
  });
});
