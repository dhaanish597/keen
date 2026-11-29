import { describe, expect, it } from "vitest";
import { isDuplicateFinal, normaliseFinal, rememberFinal, type RecentFinal } from "./dedupe.ts";

const OPTS = { windowMs: 10_000, keep: 3 } as const;
const recent = (...items: readonly [string, number][]): readonly RecentFinal[] =>
  items.map(([norm, at]) => ({ norm, at }));

describe("normaliseFinal", () => {
  it("lowercases, strips punctuation and collapses whitespace", () => {
    expect(normaliseFinal("  Hello,   WORLD! ")).toBe("hello world");
  });
  it("strips the Devanagari danda and keeps combining marks", () => {
    expect(normaliseFinal("यह कॉल स्कैम हो सकती है।")).toBe("यह कॉल स्कैम हो सकती है");
  });
  it("keeps Tamil letters intact", () => {
    expect(normaliseFinal("இந்த கால்.")).toBe("இந்த கால்");
  });
});

describe("isDuplicateFinal", () => {
  it("matches a recent final ignoring case, punctuation and spacing", () => {
    const list = recent(["hello world", 1_000]);
    expect(isDuplicateFinal("Hello,  world!", list, 2_000, OPTS)).toBe(true);
  });
  it("does not match different text", () => {
    const list = recent(["hello world", 1_000]);
    expect(isDuplicateFinal("hello there", list, 2_000, OPTS)).toBe(false);
  });
  it("does not match once the repeat falls outside the window", () => {
    const list = recent(["hello world", 1_000]);
    expect(isDuplicateFinal("hello world", list, 11_001, OPTS)).toBe(false);
  });
  it("matches any of the recent finals, not only the last", () => {
    const list = recent(["one", 1_000], ["two", 2_000], ["three", 3_000]);
    expect(isDuplicateFinal("one", list, 4_000, OPTS)).toBe(true);
  });
  it("treats text that normalises to nothing as a duplicate so it is never logged", () => {
    expect(isDuplicateFinal(" ... ", [], 0, OPTS)).toBe(true);
  });
});

describe("rememberFinal", () => {
  it("appends the normalised text and keeps only the newest entries", () => {
    let list: readonly RecentFinal[] = [];
    for (const [i, text] of ["a", "b", "c", "d"].entries()) {
      list = rememberFinal(list, text, i * 1_000, OPTS);
    }
    expect(list.map((item) => item.norm)).toEqual(["b", "c", "d"]);
  });
  it("does not mutate the input list", () => {
    const list = recent(["a", 0]);
    rememberFinal(list, "b", 1, OPTS);
    expect(list).toHaveLength(1);
  });
});
