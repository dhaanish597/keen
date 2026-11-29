import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "../../src");
const SELF_CHECKED = ["risk.ts", "step.ts"] as const;
const ALLOWED_NUMBERS = new Set(["0", "0.5", "1", "100"]);

const FORBIDDEN: ReadonlyArray<readonly [string, RegExp]> = [
  ["Date.now", /\bDate\s*\.\s*now\b/],
  ["new Date", /\bnew\s+Date\b/],
  ["performance.now", /\bperformance\s*\.\s*now\b/],
  ["Math.random", /\bMath\s*\.\s*random\b/],
  ["fetch", /\bfetch\s*\(/],
  ["XMLHttpRequest", /\bXMLHttpRequest\b/],
  ["console.", /\bconsole\s*\./],
  ["node: import", /(from\s+|import\s*\(\s*|require\s*\(\s*)["']node:/],
  ["process", /\bprocess\s*\./],
  ["crypto", /\bcrypto\s*\./],
  ["storage", /\b(localStorage|sessionStorage|indexedDB)\b/],
  ["packages/corpus import", /(from\s+|import\s*\(\s*)["'][^"']*(packages\/corpus|@keen\/corpus)/],
];

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/.*$/gm, "");
}

function stripStrings(source: string): string {
  return source.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');
}

// The engine core: src/*.ts, src/config and src/redaction. Other specs add their own folders
// under src (switchboard, ai) with their own rules; they are not scanned here.
const PURE_DIRS = ["", "config", "redaction"] as const;

function sourceFiles(): string[] {
  return PURE_DIRS.flatMap((dir) =>
    readdirSync(join(SRC, dir))
      .filter((name) => name.endsWith(".ts"))
      .map((name) => (dir === "" ? name : `${dir}/${name}`)),
  );
}

const files = sourceFiles();

describe("engine source is pure (R2.6, R8.3)", () => {
  it("scans the engine source tree", () => {
    expect(files).toEqual(expect.arrayContaining(["step.ts", "risk.ts", "matcher.ts", "config/load.ts", "redaction/redact.ts"]));
  });

  for (const file of files) {
    it(`${file} has no clock, randomness, network, logging, node: or corpus import`, () => {
      const source = stripComments(readFileSync(join(SRC, file), "utf8"));
      for (const [name, pattern] of FORBIDDEN) expect(pattern.test(source), `${file} uses ${name}`).toBe(false);
    });
  }

  for (const file of SELF_CHECKED) {
    it(`${file} has no numeric literal other than 0, 0.5, 1 and 100`, () => {
      const source = stripStrings(stripComments(readFileSync(join(SRC, file), "utf8")));
      const found = [...source.matchAll(/(?<![\w.$])\d+(?:\.\d+)?(?![\w.])/g)].map((m) => m[0]);
      expect(found.filter((n) => !ALLOWED_NUMBERS.has(n))).toEqual([]);
    });
  }

  it("the numeric-literal check sees a literal when there is one", () => {
    const found = [...stripStrings("const x = 70 + 0.5 + y1 + 'a3';").matchAll(/(?<![\w.$])\d+(?:\.\d+)?(?![\w.])/g)].map((m) => m[0]);
    expect(found).toEqual(["70", "0.5"]);
  });
});
