import { describe, expect, it } from "vitest";
import { EngineConfigError } from "../../src/errors.ts";
import { ENGINE_CONFIG, compileConfig } from "../../src/config/load.ts";
import { SIGNAL_TYPES } from "../../src/signals.ts";
import { lexiconFile, rawConfig } from "./fixtures/raw.ts";

function failure(run: () => unknown): EngineConfigError {
  try {
    run();
  } catch (error) {
    if (error instanceof EngineConfigError) return error;
    throw error;
  }
  throw new Error("expected EngineConfigError");
}

const SECRET = "zebra quokka marmalade";

describe("compileConfig", () => {
  it("compiles a valid config and indexes phrases by first token", () => {
    const config = compileConfig(
      rawConfig({
        ISOLATION_DEMAND: { en: ["Do NOT tell anyone"], hinglish: ["kisi ko mat batana"] },
        CREDENTIAL_REQUEST: { en: ["otp"] },
      }),
    );
    expect(config.lexicon.phraseCount).toBe(3);
    expect(config.lexicon.byFirstToken.get("do")).toEqual([
      { type: "ISOLATION_DEMAND", tokens: ["do", "not", "tel", "anyone"] },
    ]);
    expect(config.lexicon.byFirstToken.get("otp")?.[0]?.type).toBe("CREDENTIAL_REQUEST");
    expect(config.weights.lexiconConfidence).toBe(0.8);
  });

  it("accepts a phrase of exactly 12 tokens and a 5-digit number", () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `w${String.fromCharCode(97 + i)}`).join(" ");
    expect(() => compileConfig(rawConfig({ ACCUSATION: { en: [twelve, "case 12345"] } }))).not.toThrow();
  });

  it("rejects a file whose type differs from its file name", () => {
    const raw = rawConfig();
    raw.lexicon["ACCUSATION"] = lexiconFile("PAYMENT_DEMAND", { en: [SECRET] });
    const error = failure(() => compileConfig(raw));
    expect(error.file).toBe("lexicon/ACCUSATION.json");
    expect(error.path).toBe("type");
    expect(error.message).not.toContain(SECRET);
  });

  it("rejects a missing lexicon file", () => {
    const raw = rawConfig();
    delete raw.lexicon["REMOTE_ACCESS"];
    const error = failure(() => compileConfig(raw));
    expect(error.file).toBe("lexicon/REMOTE_ACCESS.json");
    expect(error.path).toBe("");
  });

  it("rejects an unexpected lexicon file", () => {
    const raw = rawConfig();
    raw.lexicon["EXTRA"] = lexiconFile("ACCUSATION");
    expect(failure(() => compileConfig(raw)).file).toBe("lexicon/EXTRA.json");
  });

  it("rejects a phrase repeated across files, even with different spelling", () => {
    const error = failure(() =>
      compileConfig(
        rawConfig({
          ISOLATION_DEMAND: { en: [SECRET] },
          URGENCY_THREAT: { en: ["Dummy phrase"], hinglish: [SECRET.toUpperCase()] },
        }),
      ),
    );
    expect(error.file).toBe("lexicon/URGENCY_THREAT.json");
    expect(error.path).toBe("phrases.hinglish.0");
    expect(error.message).not.toContain(SECRET);
    expect(error.message.toLowerCase()).not.toContain("zebra");
  });

  it("rejects a phrase repeated inside one file and across language lists", () => {
    const error = failure(() =>
      compileConfig(rawConfig({ ACCUSATION: { en: [SECRET], tanglish: [`${SECRET}!`] } })),
    );
    expect(error.path).toBe("phrases.tanglish.0");
  });

  it("rejects a 13-token phrase", () => {
    const thirteen = Array.from({ length: 13 }, (_, i) => `w${String.fromCharCode(97 + i)}`).join(" ");
    const error = failure(() => compileConfig(rawConfig({ ACCUSATION: { en: ["fine", thirteen] } })));
    expect(error.file).toBe("lexicon/ACCUSATION.json");
    expect(error.path).toBe("phrases.en.1");
    expect(error.message).not.toContain("wa wb");
  });

  it.each(["call 123456 now", "1234 56", "1-2-3-4-5-6", "\u0967\u0968\u0969\u096A\u096B\u096C"])(
    "rejects the phrase with a 6-digit run %s",
    (phrase) => {
      const error = failure(() => compileConfig(rawConfig({ CREDENTIAL_REQUEST: { en: [phrase] } })));
      expect(error.path).toBe("phrases.en.0");
      expect(error.message).not.toContain(phrase);
    },
  );

  it("rejects a phrase that is empty after normalisation", () => {
    const error = failure(() => compileConfig(rawConfig({ ACCUSATION: { en: ["... !?"] } })));
    expect(error.path).toBe("phrases.en.0");
  });

  it("rejects a phrase that the redact function changes, without naming it", () => {
    const redact = (text: string): string => text.replace("quokka", "[NUM]");
    const error = failure(() => compileConfig(rawConfig({ ACCUSATION: { en: [SECRET] } }), { redact }));
    expect(error.path).toBe("phrases.en.0");
    expect(error.message).not.toContain("quokka");
  });

  it("names the weights file and the field path on a bad weights file", () => {
    const raw = rawConfig();
    (raw.weights as Record<string, unknown>)["llmMinConfidence"] = 0.5;
    const error = failure(() => compileConfig(raw));
    expect(error.file).toBe("lexicon/weights.json");
    expect(error.path).toBe("llmMinConfidence");
  });

  it("names the variants file on a bad variants file", () => {
    const raw = rawConfig();
    (raw.variants as Record<string, unknown>)["latin"] = [{ from: "" }];
    expect(failure(() => compileConfig(raw)).file).toBe("lexicon/variants.json");
  });

  it("does not mutate the raw config", () => {
    const raw = rawConfig({ ACCUSATION: { en: ["a case"] } });
    const copy = JSON.stringify(raw);
    compileConfig(raw);
    expect(JSON.stringify(raw)).toBe(copy);
  });
});

describe("ENGINE_CONFIG (bundled data)", () => {
  it("compiles all 11 lexicon files at module load", () => {
    expect(ENGINE_CONFIG.lexicon.phraseCount).toBeGreaterThan(SIGNAL_TYPES.length);
    const types = new Set([...ENGINE_CONFIG.lexicon.byFirstToken.values()].flat().map((p) => p.type));
    expect([...types].sort()).toEqual([...SIGNAL_TYPES].sort());
  });
});
