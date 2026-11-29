import { describe, expect, it } from "vitest";
import { LexiconFileSchema, tokenize, ENGINE_CONFIG } from "@keen/engine";
import { REFUSALS } from "../src/result.ts";
import { HONESTY_NOTE } from "../src/tools/propose-phrase.ts";
import { call, connectedClient } from "./helpers/client.ts";
import { applyUnifiedDiff } from "./helpers/apply-diff.ts";
import { currentLexicon, realLikeDeps, realLikeFs } from "./helpers/real-like-fs.ts";
import { ScriptSchema } from "../../../scripts/lib/corpus-schema.mjs";
interface Proposal {
  accepted: boolean; issues: string[]; diff: string; file: string;
  trainImpact: { turns: number; scam: { turns: number; scripts: string[] }; benign: { turns: number; scripts: string[] } } | null;
  honestyNote: string;
}
async function propose(args: Record<string, unknown>): Promise<Proposal> {
  const out = await call(await connectedClient(realLikeDeps()), "propose_lexicon_phrase", args);
  expect(out.isError, out.text).toBe(false);
  return out.data as unknown as Proposal;
}
const NOVEL = "settle this matter before sundown or face consequences";
describe("propose_lexicon_phrase rejections", () => {
  it.each([
    ["is longer than 120 characters", { type: "URGENCY_THREAT", list: "en", phrase: `${"word ".repeat(30)}x` }, "too_long"],
    ["tokenises to nothing", { type: "URGENCY_THREAT", list: "en", phrase: " ,.- " }, "no_tokens"],
    ["has more than 12 tokens", { type: "URGENCY_THREAT", list: "en", phrase: "a b c d e f g h i j k l m" }, "too_many_tokens"],
    ["holds a long digit run", { type: "URGENCY_THREAT", list: "en", phrase: "call 1234567 right now" }, "digit_run"],
    ["changes under redaction (UPI)", { type: "URGENCY_THREAT", list: "en", phrase: "pay to ravi@okbank today" }, "changes_under_redact"],
    ["is one token for a stage-5 type", { type: "PAYMENT_DEMAND", list: "en", phrase: "zzqxwv" }, "single_token_stage5"],
  ])("rejects a phrase that %s", async (_name, args, issue) => {
    const result = await propose(args);
    expect(result.accepted).toBe(false);
    expect(result.issues).toContain(issue);
    expect(result.diff).toBe("");
  });
  it("rejects a phrase already in the lexicon, in any list of any type, after normalisation", async () => {
    const existing = LexiconFileSchema.parse(JSON.parse(currentLexicon("AUTHORITY_CLAIM"))).phrases.en[0] as string;
    const result = await propose({ type: "ACCUSATION", list: "hinglish", phrase: `  ${existing.toUpperCase()}  ` });
    expect(result.accepted).toBe(false);
    expect(result.issues).toContain("duplicate");
  });
  it("never echoes a rejected phrase", async () => {
    const out = await call(await connectedClient(realLikeDeps()), "propose_lexicon_phrase", { type: "URGENCY_THREAT", list: "en", phrase: "pay to secretperson@okbank" });
    expect(out.text).not.toContain("secretperson");
  });
  it("refuses without a checkout and a type outside the enum", async () => {
    expect((await call(await connectedClient(), "propose_lexicon_phrase", { type: "URGENCY_THREAT", list: "en", phrase: NOVEL })).text).toBe(REFUSALS.no_checkout);
    const bad = await call(await connectedClient(realLikeDeps()), "propose_lexicon_phrase", { type: "NOPE", list: "en", phrase: NOVEL });
    expect(bad.isError).toBe(true);
    expect(bad.text).not.toContain("NOPE");
  });
});
describe("propose_lexicon_phrase acceptance", () => {
  it("accepts a novel phrase and returns a diff that applies to a valid file", async () => {
    const result = await propose({ type: "URGENCY_THREAT", list: "en", phrase: NOVEL });
    expect(result.issues).toEqual([]);
    expect(result.accepted).toBe(true);
    expect(result.file).toBe("packages/engine/lexicon/URGENCY_THREAT.json");
    const current = currentLexicon("URGENCY_THREAT");
    const next = LexiconFileSchema.parse(JSON.parse(applyUnifiedDiff(result.diff, current)));
    const before = LexiconFileSchema.parse(JSON.parse(current));
    expect(next.version).toBe(before.version + 1);
    expect(next.phrases.en).toEqual([...before.phrases.en, NOVEL]);
    expect(next.phrases.hi).toEqual(before.phrases.hi);
    expect(result.diff).toContain(`+      "${NOVEL}"`);
  });
  it("marks a non-English list pending and keeps the other lists", async () => {
    const result = await propose({ type: "URGENCY_THREAT", list: "tanglish", phrase: "neram mudiyuthu seekiram sollunga" });
    const next = LexiconFileSchema.parse(JSON.parse(applyUnifiedDiff(result.diff, currentLexicon("URGENCY_THREAT"))));
    expect(next.review?.tanglish).toBe("pending");
    expect(next.phrases.tanglish.at(-1)).toBe("neram mudiyuthu seekiram sollunga");
  });
  it("adds hand to sources when no train script holds the phrase, and train ids when one does", async () => {
    const none = await propose({ type: "LEGIT_MARKER", list: "en", phrase: "qwerty asdfgh zxcvbn" });
    const noneFile = LexiconFileSchema.parse(JSON.parse(applyUnifiedDiff(none.diff, currentLexicon("LEGIT_MARKER"))));
    expect(noneFile.sources).toContain("hand");
    expect(none.trainImpact?.turns).toBe(0);
  });
  it("counts the train turns a phrase would match, split by scam and benign, with ids", async () => {
    const fs = realLikeFs();
    const lines = realLikeDeps(fs).repo.splitLines("train") ?? [];
    const scripts = lines.map((l) => ScriptSchema.parse(JSON.parse(l.raw)));
    const scam = scripts.find((s) => s.label === "scam" && s.lang === "en" && s.turns.length > 4);
    const words = (scam?.turns[2]?.text ?? "").split(/\s+/).slice(0, 4).join(" ");
    const result = await propose({ type: "URGENCY_THREAT", list: "en", phrase: words });
    expect(result.trainImpact).not.toBeNull();
    expect(result.trainImpact?.scam.scripts).toContain(scam?.id);
    expect(result.trainImpact?.turns).toBe((result.trainImpact?.scam.turns ?? 0) + (result.trainImpact?.benign.turns ?? 0));
    if (result.accepted) {
      const next = LexiconFileSchema.parse(JSON.parse(applyUnifiedDiff(result.diff, currentLexicon("URGENCY_THREAT"))));
      expect(next.sources).toContain(scam?.id);
    }
  });
  it("carries the fixed honesty note and reads no dev turn", async () => {
    const fs = realLikeFs();
    const out = await call(await connectedClient(realLikeDeps(fs)), "propose_lexicon_phrase", { type: "URGENCY_THREAT", list: "en", phrase: NOVEL });
    expect((out.data as unknown as Proposal).honestyNote).toBe(HONESTY_NOTE);
    expect(HONESTY_NOTE).toMatch(/D41/);
    expect(fs.calls.some((c) => /\/dev\b/.test(c.path) && (c.op === "readFileSync" || c.op === "readdirSync"))).toBe(false);
  });
  it("leaves the engine's compiled lexicon untouched", async () => {
    const before = ENGINE_CONFIG.lexicon.phraseCount;
    await propose({ type: "URGENCY_THREAT", list: "en", phrase: NOVEL });
    expect(ENGINE_CONFIG.lexicon.phraseCount).toBe(before);
    expect(tokenize(NOVEL, ENGINE_CONFIG.variants).length).toBeGreaterThan(3);
  });
});
