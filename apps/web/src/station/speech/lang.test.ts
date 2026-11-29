import { describe, expect, it } from "vitest";
import { LIVE_SPEECH_LANGS } from "../config.ts";
import { resolveListenLang } from "./lang.ts";

describe("resolveListenLang (live-station 4.6)", () => {
  it("ships with Tamil recognition off until the device check passes", () => {
    expect(LIVE_SPEECH_LANGS.ta).toBeNull();
  });
  it("a Tamil screen with no verified Tamil recognition listens in en-IN and says so", () => {
    expect(resolveListenLang("ta", { en: "en-IN", hi: "hi-IN", ta: null })).toEqual({
      recognitionLang: "en-IN",
      noteKey: "station.speech.ta_pending",
    });
  });
  it("uses the shipped table by default", () => {
    expect(resolveListenLang("ta").noteKey).toBe("station.speech.ta_pending");
  });
  it("listens in Tamil once the table says it is verified, with no note", () => {
    expect(resolveListenLang("ta", { en: "en-IN", hi: "hi-IN", ta: "ta-IN" })).toEqual({
      recognitionLang: "ta-IN",
      noteKey: null,
    });
  });
  it("English and Hindi listen in their own language with no note", () => {
    expect(resolveListenLang("en")).toEqual({ recognitionLang: "en-IN", noteKey: null });
    expect(resolveListenLang("hi")).toEqual({ recognitionLang: "hi-IN", noteKey: null });
  });
  it("falls back to en-IN for any language whose entry is null, with the note only for Tamil", () => {
    expect(resolveListenLang("hi", { en: "en-IN", hi: null, ta: null })).toEqual({
      recognitionLang: "en-IN",
      noteKey: null,
    });
  });
});
