import { describe, expect, it } from "vitest";
import { GhostFileSchema } from "./ghosts.ts";
import type { Ghost } from "./ghosts.ts";
import { cardOrder, choose, markedStage, start } from "./session.ts";
import type { Choice } from "./session.ts";

// caller 0 (stage 1), user 1, caller 2 (stage 2), caller 3 (no mark), user 4, caller 5 (stages 3 and 4), caller 6 (no mark)
const ghost: Ghost = GhostFileSchema.shape.ghosts.element.parse({
  id: "digital_arrest-en-01", family: "digital_arrest", lang: "en", script: "latin",
  turns: [
    { speaker: "caller", text: "c0" }, { speaker: "user", text: "u1" }, { speaker: "caller", text: "c2" }, { speaker: "caller", text: "c3" },
    { speaker: "user", text: "u4" }, { speaker: "caller", text: "c5" }, { speaker: "caller", text: "c6" },
  ],
  marks: [{ turn: 0, stage: 1 }, { turn: 2, stage: 2 }, { turn: 5, stage: 3 }, { turn: 5, stage: 4 }, { turn: 1, stage: 5 }],
});
const SAFE: Choice = "rite";

describe("markedStage", () => {
  it("is the highest stage marked on a caller turn, and null for an unmarked turn or a user turn", () => {
    expect(markedStage(ghost, 0)).toBe(1);
    expect(markedStage(ghost, 5)).toBe(4);
    expect(markedStage(ghost, 3)).toBeNull();
    expect(markedStage(ghost, 1)).toBeNull(); // a mark on a user turn never opens the cards
  });
});

describe("the practice call (replay-graveyard 11.2)", () => {
  it("starts by showing the first caller line and stopping at its stage mark", () => {
    const s = start(ghost);
    expect(s.phase).toBe("deciding");
    expect(s.shown).toEqual([{ text: "c0", turn: 0 }]);
    expect(s.stage).toBe(1);
  });
  it("after a choice shows the caller lines up to the next mark, skipping the script's own user lines", () => {
    const s = choose(ghost, start(ghost), SAFE);
    expect(s.phase).toBe("deciding");
    expect(s.shown.map((l) => l.text)).toEqual(["c0", "c2"]);
    expect(s.stage).toBe(2);
    const t = choose(ghost, s, SAFE);
    expect(t.shown.map((l) => l.text)).toEqual(["c0", "c2", "c3", "c5"]);
    expect(t.stage).toBe(4);
  });
  it("finishes after the last caller line, with one behaviour per marked caller turn", () => {
    let s = start(ghost);
    for (const kind of ["rite", "risky", "rite"] as const) s = choose(ghost, s, kind);
    expect(s.phase).toBe("done");
    expect(s.shown.at(-1)?.text).toBe("c6");
    expect(s.behaviours).toEqual([{ kind: "rite", stage: 1 }, { kind: "risky", stage: 2 }, { kind: "rite", stage: 4 }]);
  });
  it("Hang up ends it at once, counts as a safe behaviour at that stage, and shows no more lines", () => {
    const s = choose(ghost, choose(ghost, start(ghost), SAFE), "hang_up");
    expect(s.phase).toBe("done");
    expect(s.behaviours.at(-1)).toEqual({ kind: "hang_up", stage: 2 });
    expect(s.shown.map((l) => l.text)).toEqual(["c0", "c2"]);
  });
  it("remembers what the last choice was, so the page can answer it kindly", () => {
    expect(choose(ghost, start(ghost), "risky").last).toBe("risky");
    expect(start(ghost).last).toBeNull();
  });
  it("ignores a choice when there is nothing to decide", () => {
    const done = choose(ghost, start(ghost), "hang_up");
    expect(choose(ghost, done, "rite")).toEqual(done);
  });
  it("does not change the state it is given", () => {
    const s = start(ghost);
    const copy = JSON.parse(JSON.stringify(s));
    choose(ghost, s, SAFE);
    expect(s).toEqual(copy);
  });
});

describe("cardOrder", () => {
  it("always offers the three cards, rotated by the turn so the safe one is not always first", () => {
    for (let i = 0; i < 12; i += 1) expect([...cardOrder(i)].sort()).toEqual(["hang_up", "risky", "rite"]);
    expect(new Set([0, 1, 2].map((i) => cardOrder(i)[0])).size).toBe(3);
    expect(cardOrder(3)).toEqual(cardOrder(0));
  });
});
