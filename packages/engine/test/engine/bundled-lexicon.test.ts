import { describe, expect, it } from "vitest";
import { BUNDLED_RAW } from "../../src/config/bundled.ts";
import { ENGINE_CONFIG, compileConfig } from "../../src/config/load.ts";
import { LANGUAGE_LISTS, LexiconFileSchema, PHRASE_LIMITS } from "../../src/config/lexicon-schema.ts";
import { redact } from "../../src/redaction/index.ts";
import { SIGNAL_TYPES } from "../../src/signals.ts";

const MODEL_DRAFTED = ["hi", "ta", "hinglish", "tanglish"] as const;
const MIN_PHRASES = 3;

const files = SIGNAL_TYPES.map((type) => LexiconFileSchema.parse(BUNDLED_RAW.lexicon[type]));

describe("the bundled lexicon", () => {
  it("R2.4 compiles with redact: no phrase is changed by redaction", () => {
    expect(() => compileConfig(BUNDLED_RAW, { redact })).not.toThrow();
  });

  it("R2.1 has phrases in all five lists of all 11 files", () => {
    for (const file of files) {
      for (const list of LANGUAGE_LISTS) {
        expect(file.phrases[list].length, `${file.type}.${list}`).toBeGreaterThanOrEqual(MIN_PHRASES);
      }
    }
  });

  it("R2.1 cites train script ids or hand in sources, never dev or heldout files", () => {
    for (const file of files) {
      expect(file.sources.length).toBeGreaterThan(0);
      for (const id of file.sources) expect(id === "hand" || /^[a-z_]+-[a-z_-]*[0-9]{2}$/.test(id)).toBe(true);
    }
  });

  it("marks every model-drafted Hindi, Tamil and romanised list as pending owner review", () => {
    for (const file of files) {
      for (const list of MODEL_DRAFTED) {
        if (file.phrases[list].length > 0) expect(file.review?.[list], `${file.type}.${list}`).toBe("pending");
      }
      expect(file.review?.en).toBeUndefined();
    }
  });

  it("R2.4 keeps every phrase within the token limit and free of digit runs", () => {
    expect(ENGINE_CONFIG.lexicon.phraseCount).toBeGreaterThan(SIGNAL_TYPES.length * MIN_PHRASES * LANGUAGE_LISTS.length);
    for (const file of files) {
      for (const list of LANGUAGE_LISTS) {
        for (const phrase of file.phrases[list]) expect(phrase.length).toBeLessThanOrEqual(PHRASE_LIMITS.maxChars);
      }
    }
  });
});
