import { describe, expect, it } from "vitest";
import { describeVoice, pickVoice, voicesForLang, type VoiceLike } from "./voices.ts";

const v = (name: string, lang: string, localService = true): VoiceLike => ({ name, lang, localService });
const VOICES: readonly VoiceLike[] = [
  v("Samantha", "en-US"),
  v("Veena", "en-IN", false),
  v("Lekha", "hi-IN"),
  v("Google हिन्दी", "hi_IN", false),
  v("Valluvar", "ta-IN"),
];

describe("pickVoice", () => {
  it("prefers an exact language match", () => {
    expect(pickVoice(VOICES, "en-IN")?.name).toBe("Veena");
  });
  it("falls back to the same primary language", () => {
    expect(pickVoice([v("Samantha", "en-US")], "en-IN")?.name).toBe("Samantha");
  });
  it("accepts Android style underscore tags", () => {
    expect(pickVoice([v("Google हिन्दी", "hi_IN", false)], "hi-IN")?.name).toBe("Google हिन्दी");
  });
  it("prefers an on-device voice among equal matches", () => {
    expect(pickVoice(VOICES, "hi-IN")?.name).toBe("Lekha");
  });
  it("returns null when nothing matches so the browser default is used", () => {
    expect(pickVoice([v("Samantha", "en-US")], "ta-IN")).toBeNull();
    expect(pickVoice([], "en-IN")).toBeNull();
  });
});

describe("voicesForLang", () => {
  it("lists exact matches before same-language matches", () => {
    const names = voicesForLang([v("A", "hi-US"), v("B", "hi-IN")], "hi-IN").map((x) => x.name);
    expect(names).toEqual(["B", "A"]);
  });
  it("excludes other languages", () => {
    expect(voicesForLang(VOICES, "ta-IN").map((x) => x.name)).toEqual(["Valluvar"]);
  });
});

describe("describeVoice", () => {
  it("names the voice, its tag and where it runs", () => {
    expect(describeVoice(v("Veena", "en-IN", false), "en-IN")).toBe("Veena (en-IN, network)");
  });
  it("says so when the browser default is used", () => {
    expect(describeVoice(null, "ta-IN")).toBe("No ta-IN voice found. Browser default voice used.");
  });
});
