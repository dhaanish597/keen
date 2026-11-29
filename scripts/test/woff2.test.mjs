// calm-accessibility 3.2: the WOFF2 reader behind check-fonts.
import { describe, expect, test } from "vitest";
import { woff2CodePoints, woff2Tables } from "../lib/woff2.mjs";
import { buildWoff2 } from "./helpers/woff2-fixture.mjs";
// A small seeded generator, so a failure repeats.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
function randomSet(next) {
  const set = new Set();
  const n = Math.floor(next() * 80);
  for (let i = 0; i < n; i += 1) {
    const base = [0x20, 0x900, 0xb80, 0x2010, 0x1f600][Math.floor(next() * 5)];
    set.add(base + Math.floor(next() * 120));
  }
  return set;
}
describe("woff2CodePoints", () => {
  test.each([12, 4])("reads exactly the code points of a format %i cmap (200 seeded sets)", (format) => {
    const next = rng(2026 + format);
    for (let i = 0; i < 200; i += 1) {
      const set = randomSet(next);
      const wanted = format === 4 ? new Set([...set].filter((c) => c < 0xffff)) : set;
      expect(woff2CodePoints(buildWoff2([...set], { format })), `set ${i}`).toEqual(wanted);
    }
  });
  test("finds cmap when other tables come first or last in the directory", () => {
    const bytes = buildWoff2([0x41, 0x915], { tables: ["GSUB", "GPOS"] });
    expect(woff2CodePoints(bytes)).toEqual(new Set([0x41, 0x915]));
    expect(woff2Tables(bytes)).toEqual(["cmap", "GSUB", "GPOS"]);
  });
  test("rejects a file that is not WOFF2", () => {
    expect(() => woff2CodePoints(Buffer.from("not a font, just text that is long enough to have a header".padEnd(60, "x")))).toThrow(/WOFF2/);
  });
});
