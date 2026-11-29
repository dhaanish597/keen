// P50 · R3.1, R3.2, R3.3: every token pair in use meets its contrast minimum, and the table's hex
// values are the ones in index.css.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { contrastRatio } from "./contrast.ts";
import { LEGACY_ALIAS, PAIR_MIN, TOKEN_HEX, TOKEN_PAIRS, type TokenName } from "./pairs.ts";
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
  test("the unlit lamp fill is not a pair: its dashed ink rim is, at 3:1 (ui-design, Escalation stage 0)", () => {
    expect(contrastRatio(TOKEN_HEX.line, TOKEN_HEX.cream)).toBeLessThan(3);
    expect(contrastRatio(TOKEN_HEX.ink, TOKEN_HEX.cream)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(TOKEN_HEX.ink, TOKEN_HEX.line)).toBeGreaterThanOrEqual(3);
  });
  test("signal yellow is a fill only: ink on it passes, it never passes as text on cream", () => {
    expect(contrastRatio(TOKEN_HEX.ink, TOKEN_HEX.signal)).toBeGreaterThanOrEqual(PAIR_MIN.text);
    expect(contrastRatio(TOKEN_HEX.signal, TOKEN_HEX.cream)).toBeLessThan(PAIR_MIN["large-text"]);
    expect(TOKEN_PAIRS.some((p) => p.fg === "signal" && p.bg === "cream")).toBe(false);
  });
  test("the page and the plate are the surfaces: every ink in use reaches 4.5:1 on both", () => {
    for (const fg of ["ink", "muted", "exchange", "teal", "amber", "rust", "danger", "safe"] as const) {
      for (const bg of ["cream", "plate"] as const) {
        expect(contrastRatio(TOKEN_HEX[fg], TOKEN_HEX[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(PAIR_MIN.text);
      }
    }
  });
});
describe("legacy token names are remapped to bright tokens (F1)", () => {
  test.each(Object.entries(LEGACY_ALIAS))("--color-%s resolves to --color-%s in index.css", (legacy, target) => {
    const match = new RegExp(`--color-${legacy}:\\s*var\\(--color-${target}\\)\\s*;`).exec(CSS);
    expect(match, `--color-${legacy}: var(--color-${target})`).not.toBeNull();
  });
  test("every legacy name that was used as text reaches 4.5:1 on cream and on a plate", () => {
    for (const name of ["bone", "cloak", "brass", "dress", "keen", "graphite", "amber-deep", "dress-deep"] as const) {
      const hex = TOKEN_HEX[LEGACY_ALIAS[name]];
      for (const bg of ["cream", "plate"] as const) {
        expect(contrastRatio(hex, TOKEN_HEX[bg]), `${name} on ${bg}`).toBeGreaterThanOrEqual(PAIR_MIN.text);
      }
    }
  });
  test("the stage colours are semantic aliases of the five stage tokens", () => {
    const stages = ["exchange", "teal", "amber", "rust", "danger"];
    stages.forEach((token, i) => {
      expect(new RegExp(`--color-stage-${i + 1}:\\s*var\\(--color-${token}\\)\\s*;`).test(CSS), `stage-${i + 1}`).toBe(true);
    });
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
