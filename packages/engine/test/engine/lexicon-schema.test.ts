import { describe, expect, it } from "vitest";
import variantsJson from "../../lexicon/variants.json" with { type: "json" };
import {
  LANGUAGE_LISTS,
  LexiconFileSchema,
  PHRASE_LIMITS,
  VariantsSchema,
} from "../../src/config/lexicon-schema.ts";

type Json = Record<string, unknown>;

const sample = {
  type: "ISOLATION_DEMAND",
  version: 1,
  sources: ["hand"],
  phrases: { en: ["do not tell anyone"], hi: [], ta: [], hinglish: ["kisi ko mat batana"], tanglish: [] },
};

function edit(change: (draft: Json) => void): unknown {
  const draft = JSON.parse(JSON.stringify(sample)) as Json;
  change(draft);
  return draft;
}

describe("LexiconFileSchema", () => {
  it("accepts a valid file", () => {
    expect(LexiconFileSchema.safeParse(sample).success).toBe(true);
  });

  it("lists the five phrase lists", () => {
    expect(LANGUAGE_LISTS).toEqual(["en", "hi", "ta", "hinglish", "tanglish"]);
  });

  it.each(LANGUAGE_LISTS)("rejects a missing %s list", (list) => {
    const bad = edit((d) => delete (d["phrases"] as Json)[list]);
    expect(LexiconFileSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects an extra top-level field and an extra phrase list", () => {
    expect(LexiconFileSchema.safeParse(edit((d) => (d["note"] = "x"))).success).toBe(false);
    expect(LexiconFileSchema.safeParse(edit((d) => ((d["phrases"] as Json)["fr"] = []))).success).toBe(false);
  });

  it("accepts an optional per-list review mark", () => {
    const marked = edit((d) => (d["review"] = { hinglish: "pending", hi: "done" }));
    expect(LexiconFileSchema.safeParse(marked).success).toBe(true);
    expect(LexiconFileSchema.safeParse(edit((d) => (d["review"] = {}))).success).toBe(true);
  });
  it.each([
    ["an unknown list", { fr: "pending" }],
    ["an unknown status", { hi: "maybe" }],
    ["a non-object", "pending"],
  ])("rejects a review mark with %s", (_name, review) => {
    expect(LexiconFileSchema.safeParse(edit((d) => (d["review"] = review))).success).toBe(false);
  });
  it("rejects empty sources", () => {
    expect(LexiconFileSchema.safeParse(edit((d) => (d["sources"] = []))).success).toBe(false);
  });

  it.each(["Hand", "script 01", "digital_arrest-hi-2", "01", "digital_arrest"])(
    "rejects the bad source id %s",
    (id) => {
      expect(LexiconFileSchema.safeParse(edit((d) => (d["sources"] = [id]))).success).toBe(false);
    },
  );

  it.each(["hand", "digital_arrest-hi-02", "benign-bank_callback-en-01"])(
    "accepts the source id %s",
    (id) => {
      expect(LexiconFileSchema.safeParse(edit((d) => (d["sources"] = [id]))).success).toBe(true);
    },
  );

  it("rejects an empty phrase and a phrase over the length limit", () => {
    expect(LexiconFileSchema.safeParse(edit((d) => ((d["phrases"] as Json)["en"] = [""]))).success).toBe(false);
    const long = "a".repeat(PHRASE_LIMITS.maxChars + 1);
    expect(LexiconFileSchema.safeParse(edit((d) => ((d["phrases"] as Json)["en"] = [long]))).success).toBe(false);
  });

  it("rejects a type outside the closed enum and version 0", () => {
    expect(LexiconFileSchema.safeParse(edit((d) => (d["type"] = "OTHER"))).success).toBe(false);
    expect(LexiconFileSchema.safeParse(edit((d) => (d["version"] = 0))).success).toBe(false);
  });
});

describe("VariantsSchema", () => {
  it("parses the bundled variants.json", () => {
    expect(VariantsSchema.safeParse(variantsJson).success).toBe(true);
  });

  it("accepts from/to and collapseRepeats rules", () => {
    const ok = {
      version: 1,
      latin: [{ from: "ee", to: "i" }, { collapseRepeats: true }],
      devanagari: [],
      tamil: [],
    };
    expect(VariantsSchema.safeParse(ok).success).toBe(true);
  });

  it("rejects an empty from, an extra rule field and a missing script", () => {
    const base = { version: 1, latin: [], devanagari: [], tamil: [] };
    expect(VariantsSchema.safeParse({ ...base, latin: [{ from: "", to: "i" }] }).success).toBe(false);
    expect(VariantsSchema.safeParse({ ...base, latin: [{ from: "a", to: "b", x: 1 }] }).success).toBe(false);
    expect(VariantsSchema.safeParse({ ...base, latin: [{ collapseRepeats: false }] }).success).toBe(false);
    const { tamil: _tamil, ...missing } = base;
    expect(VariantsSchema.safeParse(missing).success).toBe(false);
  });
});
