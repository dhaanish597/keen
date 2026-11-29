import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_MANIFEST,
  VoiceManifestSchema,
  loadManifest,
  operatorClipUrl,
  parseManifest,
  playLine,
  resolveLine,
  type LineDeps,
  type SpeakItem,
  type VoiceManifest,
} from "./lines.ts";
import type { VoiceLike } from "./speech/voices.ts";

const MANIFEST: VoiceManifest = { en: ["cutin.alerted", "hangup.prompt.title"], hi: ["cutin.alerted"], ta: [] };
const v = (name: string, lang: string): VoiceLike => ({ name, lang, localService: true });
const VOICES = [v("Veena", "en-IN"), v("Lekha", "hi-IN")];

describe("resolveLine order (live-station 8.3)", () => {
  it("uses the operator line when the manifest lists the key for the language", () => {
    expect(resolveLine("cutin.alerted", "hi", MANIFEST, VOICES)).toEqual({ key: "cutin.alerted", source: "operator", lang: "hi" });
  });
  it("falls back to speech synthesis when only the voice exists", () => {
    expect(resolveLine("cutin.listening", "en", MANIFEST, VOICES)).toEqual({ key: "cutin.listening", source: "tts", lang: "en" });
    expect(resolveLine("hangup.prompt.title", "hi", MANIFEST, VOICES).source).toBe("tts");
  });
  it("shows the line as text when there is no recording and no voice for the language", () => {
    expect(resolveLine("cutin.alerted", "ta", MANIFEST, VOICES)).toEqual({ key: "cutin.alerted", source: "text", lang: "ta" });
    expect(resolveLine("cutin.listening", "en", MANIFEST, [])).toEqual({ key: "cutin.listening", source: "text", lang: "en" });
  });
  it("a recording in another language does not count", () => {
    expect(resolveLine("hangup.prompt.title", "hi", MANIFEST, [])).toMatchObject({ source: "text" });
  });
  it("accepts a same-language voice with another region", () => {
    expect(resolveLine("x.y", "en", EMPTY_MANIFEST, [v("Samantha", "en-US")]).source).toBe("tts");
  });
});

describe("voice manifest", () => {
  it("parses the shipped shape and builds clip URLs", () => {
    expect(VoiceManifestSchema.parse({ en: ["a.b"], hi: [], ta: [] })).toEqual({ en: ["a.b"], hi: [], ta: [] });
    expect(operatorClipUrl("hi", "cutin.alerted")).toBe("/voice/hi/cutin.alerted.webm");
  });
  it("rejects keys with characters outside a-z, dot and underscore, and missing languages", () => {
    expect(VoiceManifestSchema.safeParse({ en: ["../x"], hi: [], ta: [] }).success).toBe(false);
    expect(VoiceManifestSchema.safeParse({ en: ["A.b"], hi: [], ta: [] }).success).toBe(false);
    expect(VoiceManifestSchema.safeParse({ en: [], hi: [] }).success).toBe(false);
  });
  it("parseManifest returns an empty manifest for anything invalid, never throwing", () => {
    expect(parseManifest({ nope: 1 })).toEqual(EMPTY_MANIFEST);
    expect(parseManifest(null)).toEqual(EMPTY_MANIFEST);
    expect(parseManifest({ en: ["a.b"], hi: [], ta: [] })).toEqual({ en: ["a.b"], hi: [], ta: [] });
  });
  it("loadManifest reads the file, and falls back to empty on a 404, bad JSON or a network error", async () => {
    const ok = vi.fn(async () => new Response(JSON.stringify({ en: ["a.b"], hi: [], ta: [] })));
    expect((await loadManifest(ok as unknown as typeof fetch)).en).toEqual(["a.b"]);
    expect(ok).toHaveBeenCalledWith("/voice/manifest.json");
    expect(await loadManifest(vi.fn(async () => new Response("", { status: 404 })) as unknown as typeof fetch)).toEqual(EMPTY_MANIFEST);
    expect(await loadManifest(vi.fn(async () => new Response("{nope")) as unknown as typeof fetch)).toEqual(EMPTY_MANIFEST);
    expect(await loadManifest(vi.fn(async () => Promise.reject(new Error("offline"))) as unknown as typeof fetch)).toEqual(EMPTY_MANIFEST);
  });
});

function fakeDeps(over: Partial<LineDeps> = {}) {
  const calls: string[] = [];
  const utterance = { onend: null, onerror: null, onstart: null } as unknown as SpeechSynthesisUtterance;
  const synth = {
    speaking: false,
    cancel: vi.fn(),
    speak: vi.fn(() => void calls.push("speak")),
  } as unknown as SpeechSynthesis;
  const activity: unknown[] = [];
  const deps: LineDeps = {
    recognition: { pause: () => void calls.push("pause"), resume: () => void calls.push("resume") },
    text: (key) => `text of ${key}`,
    now: () => 5_000,
    synth,
    voices: [{ name: "Veena", lang: "en-IN", localService: true } as SpeechSynthesisVoice],
    makeUtterance: () => utterance,
    playClip: null,
    onSpeaking: (a) => void activity.push(a),
    fallbackMs: 20_000,
    ...over,
  };
  return { deps, calls, synth, utterance, activity };
}
const tts: SpeakItem = { key: "cutin.listening", source: "tts", lang: "en" };
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("playLine", () => {
  it("pauses recognition before speaking, resumes after the end, and resolves done once", async () => {
    const { deps, calls, utterance } = fakeDeps();
    const result = playLine(tts, deps);
    expect(calls).toEqual(["pause", "speak"]);
    utterance.onend?.(new Event("end") as SpeechSynthesisEvent);
    utterance.onend?.(new Event("end") as SpeechSynthesisEvent);
    expect(await result).toBe("done");
    vi.advanceTimersByTime(60_000);
    expect(calls).toEqual(["pause", "speak", "resume"]);
  });
  it("resolves failed on a speech error and still resumes recognition once", async () => {
    const { deps, calls, utterance } = fakeDeps();
    const result = playLine(tts, deps);
    utterance.onerror?.({ error: "synthesis-failed" } as SpeechSynthesisErrorEvent);
    utterance.onend?.(new Event("end") as SpeechSynthesisEvent);
    expect(await result).toBe("failed");
    expect(calls.filter((c) => c === "resume")).toHaveLength(1);
  });
  it("gives up after 20 s when speech never reports an end, and resumes recognition", async () => {
    const { deps, calls, utterance } = fakeDeps();
    const result = playLine(tts, deps);
    vi.advanceTimersByTime(19_999);
    expect(calls).not.toContain("resume");
    vi.advanceTimersByTime(1);
    expect(await result).toBe("failed");
    utterance.onend?.(new Event("end") as SpeechSynthesisEvent);
    expect(calls.filter((c) => c === "resume")).toHaveLength(1);
  });
  it("tells the echo guard when speech starts and ends, with the spoken text", async () => {
    const { deps, utterance, activity } = fakeDeps();
    const result = playLine(tts, deps);
    expect(activity).toEqual([{ speaking: true, lastEndAt: null, lastText: "text of cutin.listening" }]);
    utterance.onend?.(new Event("end") as SpeechSynthesisEvent);
    await result;
    expect(activity.at(-1)).toEqual({ speaking: false, lastEndAt: 5_000, lastText: "text of cutin.listening" });
  });
  it("plays an operator clip through the clip player with the same pause and resume", async () => {
    let finish: (problem: string | null) => void = () => undefined;
    const playClip = vi.fn((_item: SpeakItem, done: (problem: string | null) => void) => void (finish = done));
    const { deps, calls } = fakeDeps({ playClip });
    const item: SpeakItem = { key: "cutin.alerted", source: "operator", lang: "en" };
    const result = playLine(item, deps);
    expect(playClip).toHaveBeenCalledWith(item, expect.any(Function));
    expect(calls).toEqual(["pause"]);
    finish(null);
    finish(null);
    expect(await result).toBe("done");
    expect(calls).toEqual(["pause", "resume"]);
  });
  it("fails calmly, without pausing, when a clip is wanted but there is no clip player", async () => {
    const { deps, calls } = fakeDeps({ playClip: null });
    expect(await playLine({ key: "k", source: "family", lang: "en" }, deps)).toBe("failed");
    expect(calls).toEqual([]);
  });
  it("fails calmly when speech is wanted but the browser has no speech synthesis", async () => {
    const { deps, calls } = fakeDeps({ synth: null });
    expect(await playLine(tts, deps)).toBe("failed");
    expect(calls).toEqual([]);
  });
  it("resolves a text line at once, without touching recognition or sound", async () => {
    const { deps, calls, synth } = fakeDeps();
    expect(await playLine({ key: "k", source: "text", lang: "en" }, deps)).toBe("done");
    expect(calls).toEqual([]);
    expect(synth.speak).not.toHaveBeenCalled();
  });
  it("a clip error resolves failed and resumes recognition", async () => {
    const playClip = vi.fn((_i: SpeakItem, done: (p: string | null) => void) => done("decode error"));
    const { deps, calls } = fakeDeps({ playClip });
    expect(await playLine({ key: "k", source: "operator", lang: "en" }, deps)).toBe("failed");
    expect(calls).toEqual(["pause", "resume"]);
  });
});
