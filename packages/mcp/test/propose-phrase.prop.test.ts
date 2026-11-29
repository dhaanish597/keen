// P48 · R5.1, R5.3, R5.4: propose_lexicon_phrase never writes, and an accepted diff applies
// to a file that LexiconFileSchema accepts and differs only in the chosen list, version,
// sources and review.
import { afterAll, describe, expect } from "vitest";
import { fc, test } from "@fast-check/vitest";
import { LANGUAGE_LISTS, LexiconFileSchema, SIGNAL_TYPES } from "@keen/engine";
import { runPropose, type ProposeArgs } from "../src/tools/propose-phrase.ts";
import { applyUnifiedDiff } from "./helpers/apply-diff.ts";
import { createFakeFs } from "./helpers/fake-fs.ts";
import { currentLexicon, realLikeDeps, realLikeFiles } from "./helpers/real-like-fs.ts";
const EXISTING = SIGNAL_TYPES.flatMap((type) => {
  const file = LexiconFileSchema.parse(JSON.parse(currentLexicon(type)));
  return LANGUAGE_LISTS.flatMap((list) => file.phrases[list].slice(0, 6));
});
const WORDS = ["aap", "ka", "paisa", "पैसा", "पाँच", "உடனே", "பணம்", "otp", "pin", "०१२३४५६७", "1234567", "9 8 7 6 5 4", "ravi@okbank", "the", "now"];
const FRESH = ["sundown", "lantern", "kettle", "orchard", "ferry", "monsoon", "tamarind", "veranda", "harbour"];
const PHRASE = fc.oneof(
  fc.string({ maxLength: 60 }),
  fc.array(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 14 }).map((w) => w.join(" ")),
  fc.array(fc.constantFrom(...FRESH), { minLength: 2, maxLength: 6 }).map((w) => w.join(" ")),
  fc.constantFrom(...EXISTING).chain((p) => fc.constantFrom(p, p.toUpperCase(), ` ${p} `, p.replaceAll(" ", "  "))),
  fc.string({ minLength: 100, maxLength: 200 }),
);
const ARGS = fc.record({ type: fc.constantFrom(...SIGNAL_TYPES), list: fc.constantFrom(...LANGUAGE_LISTS), phrase: PHRASE });
const WRITE_LIKE = /write|append|rename|unlink|rm|mkdir|copy|truncate|chmod|open|symlink|link/i;
function spyFs() {
  const fs = createFakeFs(realLikeFiles());
  const touched: string[] = [];
  const proxy = new Proxy(fs, {
    get(target, prop, receiver) {
      if (typeof prop === "string" && WRITE_LIKE.test(prop)) touched.push(prop);
      return Reflect.get(target, prop, receiver);
    },
  });
  return { fs: proxy, touched };
}
let accepted = 0;
let rejected = 0;
describe("P48 · R5.1, R5.3, R5.4 propose_lexicon_phrase", () => {
  test.prop({ args: ARGS }, { numRuns: 250 })("makes no write and an accepted diff is valid and minimal", ({ args }: { args: ProposeArgs }) => {
    const { fs, touched } = spyFs();
    const result = runPropose(realLikeDeps(fs), args);
    expect(touched).toEqual([]);
    const data = result.structuredContent as { accepted: boolean; issues: string[]; diff: string };
    const phrase = args.phrase.trim();
    if (!data.accepted) {
      rejected += 1;
      expect(data.diff).toBe("");
      expect(data.issues.length).toBeGreaterThan(0);
      if (phrase.length >= 8) expect(JSON.stringify(result)).not.toContain(JSON.stringify(phrase).slice(1, -1));
      return;
    }
    accepted += 1;
    const current = currentLexicon(args.type);
    const before = LexiconFileSchema.parse(JSON.parse(current));
    const next = LexiconFileSchema.parse(JSON.parse(applyUnifiedDiff(data.diff, current)));
    expect(next.type).toBe(before.type);
    expect(next.version).toBe(before.version + 1);
    const holding = LANGUAGE_LISTS.filter((l) => next.phrases[l].includes(phrase));
    expect(holding).toEqual([args.list]);
    expect(next.phrases[args.list]).toEqual([...before.phrases[args.list], phrase]);
    for (const list of LANGUAGE_LISTS.filter((l) => l !== args.list)) expect(next.phrases[list]).toEqual(before.phrases[list]);
    expect(next.sources).toEqual(expect.arrayContaining([...before.sources]));
    const reviewChanged = LANGUAGE_LISTS.filter((l) => next.review?.[l] !== before.review?.[l]);
    expect(reviewChanged.every((l) => l === args.list && l !== "en")).toBe(true);
  });
  afterAll(() => {
    expect(accepted, "the generator must reach accepted proposals").toBeGreaterThan(10);
    expect(rejected, "the generator must reach rejected proposals").toBeGreaterThan(10);
  });
});
