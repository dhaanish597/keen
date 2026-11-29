// P50 · R3.1, R3.2, R3.3: every token pair in use meets its contrast minimum, and the table's hex
// values are the ones in index.css.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { contrastRatio } from "./contrast.ts";
import { PAIR_MIN, TOKEN_HEX, TOKEN_PAIRS, type TokenName } from "./pairs.ts";
const CSS = readFileSync(resolve(import.meta.dirname, "../index.css"), "utf8");
describe("P50 · R3.1 R3.2 R3.3 every pair in TOKEN_PAIRS reaches its minimum", () => {
  test("for any pair drawn from the table", () => {
    fc.assert(
      fc.property(fc.constantFrom(...TOKEN_PAIRS), (pair) => {
        const ratio = contrastRatio(TOKEN_HEX[pair.fg], TOKEN_HEX[pair.bg]);
        expect(ratio, `${pair.mode} ${pair.fg} on ${pair.bg} (${pair.use})`).toBeGreaterThanOrEqual(PAIR_MIN[pair.use]);
      }),
      { numRuns: 200 },
    );
  });
  test("exhaustively, so no row is missed by sampling", () => {
    for (const pair of TOKEN_PAIRS) {
      expect(contrastRatio(TOKEN_HEX[pair.fg], TOKEN_HEX[pair.bg]), `${pair.mode} ${pair.fg}/${pair.bg}`).toBeGreaterThanOrEqual(PAIR_MIN[pair.use]);
    }
  });
  test("every keen-card pair reaches 7:1 (R3.3)", () => {
    const keen = TOKEN_PAIRS.filter((p) => p.mode === "keen");
    expect(keen.length).toBeGreaterThan(0);
    for (const pair of keen) expect(contrastRatio(TOKEN_HEX[pair.fg], TOKEN_HEX[pair.bg])).toBeGreaterThanOrEqual(7);
  });
  test("the unlit lamp fill is not a pair: its outline token is, at 3:1 (design, analysis note 1)", () => {
    expect(contrastRatio(TOKEN_HEX["lamp-off"], TOKEN_HEX.bakelite)).toBeLessThan(3);
    expect(contrastRatio(TOKEN_HEX.brass, TOKEN_HEX.bakelite)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(TOKEN_HEX.graphite, TOKEN_HEX.paper)).toBeGreaterThanOrEqual(3);
  });
});
describe("TOKEN_HEX matches index.css", () => {
  test.each(Object.entries(TOKEN_HEX))("--color-%s", (name, hex) => {
    const match = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(CSS);
    expect(match?.[1]?.toLowerCase(), `--color-${name} in index.css`).toBe(hex);
  });
  test("every raw colour token in index.css has a row in TOKEN_HEX", () => {
    const names = [...CSS.matchAll(/--color-([a-z-]+):\s*#[0-9a-fA-F]{6}\s*;/g)].map((m) => m[1] as TokenName);
    for (const name of names) expect(TOKEN_HEX, name).toHaveProperty(name);
  });
});
