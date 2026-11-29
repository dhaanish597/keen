import { fc, test as fcTest } from "@fast-check/vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ENGINE_CONFIG } from "../../src/config/load.ts";
import { FAMILIES } from "../../src/graveyard/families.ts";
import { FAMILY_LEXICON, FamilyLexiconSchema, guessFamily } from "../../src/graveyard/family-guess.ts";
import type { FamilyLexicon } from "../../src/graveyard/family-guess.ts";
import { tokenize } from "../../src/normalize.ts";
import { redact } from "../../src/redaction/redact.ts";

const TRAIN = join(import.meta.dirname, "../../../corpus/data/train");
type Script = { id: string; family: string; lang: string; label: string; turns: { speaker: string; text: string }[] };
function trainScams(): Script[] {
  return readdirSync(TRAIN)
    .filter((name) => name.endsWith(".jsonl"))
    .flatMap((name) => readFileSync(join(TRAIN, name), "utf8").split("\n").filter((l) => l !== "").map((l) => JSON.parse(l) as Script))
    .filter((s) => s.label === "scam");
}
const callerTexts = (s: Script): string[] => s.turns.filter((t) => t.speaker === "caller").map((t) => t.text);

const MINI: FamilyLexicon = FamilyLexiconSchema.parse({
  version: 1,
  minHits: 2,
  sources: ["hand"],
  families: Object.fromEntries(FAMILIES.map((f) => [f, { en: [], hi: [], ta: [] }])),
});
const mini = (over: Record<string, readonly string[]>, minHits = 2): FamilyLexicon => ({
  ...MINI,
  minHits,
  families: { ...MINI.families, ...Object.fromEntries(Object.entries(over).map(([f, en]) => [f, { en, hi: [], ta: [] }])) },
});

describe("guessFamily algorithm (replay-graveyard 7.2)", () => {
  const lex = mini({ bank_kyc: ["red moon", "blue sea", "green hill"], courier_customs: ["alpha beta", "gamma delta"] });
  it("returns the family with the most distinct phrase hits", () => {
    expect(guessFamily(["the red moon and the blue sea"], lex)).toBe("bank_kyc");
  });
  it("counts a phrase once however often it appears", () => {
    expect(guessFamily(["red moon red moon red moon"], lex)).toBe("unknown");
  });
  it("counts hits across texts", () => {
    expect(guessFamily(["red moon", "later blue sea"], lex)).toBe("bank_kyc");
  });
  it("is below minHits when only one phrase hits", () => {
    expect(guessFamily(["a red moon"], lex)).toBe("unknown");
    expect(guessFamily(["a red moon"], { ...lex, minHits: 1 })).toBe("bank_kyc");
  });
  it("is unknown on a tie, and a one-hit lead is enough", () => {
    expect(guessFamily(["red moon blue sea alpha beta gamma delta"], lex)).toBe("unknown");
    expect(guessFamily(["red moon blue sea green hill alpha beta gamma delta"], lex)).toBe("bank_kyc");
  });
  it("is unknown for no text, empty text and unrelated text", () => {
    expect(guessFamily([], lex)).toBe("unknown");
    expect(guessFamily(["", "   "], lex)).toBe("unknown");
    expect(guessFamily(["nothing to see here"], lex)).toBe("unknown");
  });
  it("matches whole tokens in order, not substrings", () => {
    expect(guessFamily(["moon red blue sea"], lex)).toBe("unknown");
    expect(guessFamily(["redmoon bluesea"], lex)).toBe("unknown");
  });
  it("uses the engine's token normalisation (case and spelling variants)", () => {
    expect(guessFamily(["RED Moon, Blue-Sea!"], lex)).toBe("bank_kyc");
  });
  fcTest.prop([fc.array(fc.constantFrom("red moon", "blue sea", "green hill", "alpha beta", "x y"), { maxLength: 8 })], { numRuns: 200 })(
    "the answer does not depend on the order of the texts",
    (texts) => {
      expect(guessFamily([...texts].reverse(), lex)).toBe(guessFamily(texts, lex));
    },
  );
});

describe("the bundled family lexicon (replay-graveyard 5.3)", () => {
  it("parses, and names only train ids or hand as its sources", () => {
    const train = new Set(trainScams().map((s) => s.id));
    for (const id of FAMILY_LEXICON.sources) expect(id === "hand" || train.has(id), id).toBe(true);
  });
  it("marks Hindi and Tamil as pending review", () => {
    expect(FAMILY_LEXICON.review).toEqual({ hi: "pending", ta: "pending" });
  });
  it("has phrases for every family in every language", () => {
    for (const family of FAMILIES) {
      for (const lang of ["en", "hi", "ta"] as const) {
        expect(FAMILY_LEXICON.families[family][lang].length, `${family}.${lang}`).toBeGreaterThanOrEqual(4);
      }
    }
  });
  it("every phrase belongs to one family only and survives redaction unchanged", () => {
    const owner = new Map<string, string>();
    for (const family of FAMILIES) {
      for (const phrase of Object.values(FAMILY_LEXICON.families[family]).flat()) {
        const key = tokenize(phrase, ENGINE_CONFIG.variants).map((t) => t.norm).join(" ");
        expect(key, `${family}: empty phrase`).not.toBe("");
        expect(owner.get(key) ?? family, `phrase shared by two families: ${key}`).toBe(family);
        owner.set(key, family);
        expect(redact(phrase)).toBe(phrase);
      }
    }
  });
  const scams = trainScams();
  it("reads 32 train scam scripts, four for each of eight families", () => {
    expect(scams).toHaveLength(32);
  });
  it.each(scams.map((s) => [s.id, s] as const))("names the family of train script %s", (_id, script) => {
    expect(guessFamily(callerTexts(script), FAMILY_LEXICON)).toBe(script.family);
  });
});
