// replay-graveyard 5.3: lexicon/families.json is built from train only, and validate-corpus checks it
// like every other lexicon file (sources are "hand" or train ids).
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { validateLexiconSources } from "../lib/corpus-lexicon.mjs";

const ROOT = resolve(import.meta.dirname, "../..");
const DATA = join(ROOT, "packages/corpus/data");
const LEXICON = join(ROOT, "packages/engine/lexicon");

describe("families.json sources", () => {
  test("the real file passes the lexicon source check", () => {
    expect(validateLexiconSources(DATA, LEXICON)).toEqual([]);
  });
  test("a source outside train fails, and the failure names families.json", () => {
    const dir = mkdtempSync(join(tmpdir(), "keen-fam-"));
    cpSync(join(LEXICON, "families.json"), join(dir, "families.json"));
    const file = JSON.parse(readFileSync(join(dir, "families.json"), "utf8"));
    file.sources = [...file.sources, "demo-digital_arrest-en-01"];
    writeFileSync(join(dir, "families.json"), JSON.stringify(file));
    const failures = validateLexiconSources(DATA, dir);
    expect(failures).toEqual([{ file: "lexicon/families.json", rule: "lexicon-source", detail: `sources.${file.sources.length - 1}` }]);
  });
});
