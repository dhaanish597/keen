import { FAMILIES } from "@keen/engine";
import { describe, expect, it } from "vitest";
import { GHOSTS, GhostFileSchema, chooseGhost, mostBuriedFamily } from "./ghosts.ts";
import type { GhostFile } from "./ghosts.ts";

const turn = (speaker: "caller" | "user", text: string) => ({ speaker, text });
const ghost = (id: string, family: string, lang: string) => ({
  id, family, lang, script: "latin",
  turns: [turn("caller", "a"), turn("user", "b"), turn("caller", "c"), turn("user", "d"), turn("caller", "e"), turn("user", "f")],
  marks: [{ turn: 0, stage: 1 }],
});
const FILE = GhostFileSchema.parse({
  version: 1, source: "train", defaults: { en: "digital_arrest-en-01", hi: "bank_kyc-hi-01" },
  ghosts: [ghost("digital_arrest-en-01", "digital_arrest", "en"), ghost("bank_kyc-en-03", "bank_kyc", "en"), ghost("job_task-en-03", "job_task", "en"), ghost("bank_kyc-hi-01", "bank_kyc", "hi")],
}) as GhostFile;

describe("mostBuriedFamily (replay-graveyard 11.1)", () => {
  it("is the family with the most tombstones, ignoring unknown", () => {
    expect(mostBuriedFamily(["bank_kyc", "job_task", "bank_kyc", "unknown", "unknown", "unknown"])).toBe("bank_kyc");
  });
  it("breaks a tie by the fixed family order, so the answer never depends on arrival order", () => {
    expect(mostBuriedFamily(["job_task", "bank_kyc"])).toBe("bank_kyc");
    expect(mostBuriedFamily(["bank_kyc", "job_task"])).toBe("bank_kyc");
  });
  it("is null for nothing, or only unknown", () => {
    expect(mostBuriedFamily([])).toBeNull();
    expect(mostBuriedFamily(["unknown"])).toBeNull();
  });
});

describe("chooseGhost", () => {
  it("takes the ghost of the most buried family in the viewer's language", () => {
    expect(chooseGhost({ lang: "en", buried: ["job_task", "job_task", "bank_kyc"], file: FILE })?.ghost.id).toBe("job_task-en-03");
  });
  it("takes the language default when nothing is buried, or the family has no ghost in that language", () => {
    expect(chooseGhost({ lang: "en", buried: [], file: FILE })?.ghost.id).toBe("digital_arrest-en-01");
    expect(chooseGhost({ lang: "en", buried: ["electricity"], file: FILE })?.ghost.id).toBe("digital_arrest-en-01");
    expect(chooseGhost({ lang: "hi", buried: ["job_task"], file: FILE })?.ghost.id).toBe("bank_kyc-hi-01");
  });
  it("falls back to an English ghost, and says so, when the language has none", () => {
    const choice = chooseGhost({ lang: "ta", buried: ["bank_kyc"], file: FILE });
    expect(choice).toEqual({ ghost: expect.objectContaining({ id: "bank_kyc-en-03", lang: "en" }), fellBackToEnglish: true });
    expect(chooseGhost({ lang: "en", buried: [], file: FILE })?.fellBackToEnglish).toBe(false);
  });
  it("is null when there is no ghost at all", () => {
    expect(chooseGhost({ lang: "en", buried: [], file: { ...FILE, ghosts: [], defaults: {} } })).toBeNull();
  });
});

describe("the committed ghost list", () => {
  it("parses, is from train, and has a default for every language it covers", () => {
    expect(GHOSTS.source).toBe("train");
    for (const g of GHOSTS.ghosts) expect(FAMILIES).toContain(g.family);
    for (const lang of new Set(GHOSTS.ghosts.map((g) => g.lang))) expect(GHOSTS.defaults[lang]).toBeTruthy();
  });
  it("gives every ghost at least one stage-marked caller turn, because that is where the cards appear", () => {
    for (const g of GHOSTS.ghosts) {
      const markedCaller = g.marks.filter((m) => g.turns[m.turn]?.speaker === "caller");
      expect(markedCaller.length, g.id).toBeGreaterThan(0);
    }
  });
  it("chooses a real ghost for every UI language", () => {
    for (const lang of ["en", "hi", "ta"] as const) expect(chooseGhost({ lang, buried: [] })).not.toBeNull();
  });
});
