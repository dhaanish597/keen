import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = join(import.meta.dirname, "../../src/redaction");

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
];

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

const files = readdirSync(DIR).filter((name) => name.endsWith(".ts"));

describe("redaction source is pure (R1.2, R1.6)", () => {
  it("scans the redaction source files", () => {
    expect(files).toEqual(expect.arrayContaining(["redact.ts", "window.ts", "units.ts", "runs.ts", "identifiers.ts", "escape.ts", "config.ts"]));
  });

  for (const file of files) {
    it(`${file} has no clock, randomness, network, logging or node: import`, () => {
      const source = stripComments(readFileSync(join(DIR, file), "utf8"));
      for (const [name, pattern] of FORBIDDEN) expect(pattern.test(source), `${file} uses ${name}`).toBe(false);
    });

    it(`${file} never puts a variable into a thrown error`, () => {
      const source = stripComments(readFileSync(join(DIR, file), "utf8"));
      for (const match of source.matchAll(/throw\s+new\s+\w+\(([^)]*)\)/g)) {
        expect(match[1], `${file}: ${match[0]}`).toMatch(/^\s*(["'][^"'`$]*["']\s*(,\s*)?)*$|^\s*REDACTION_CONFIG_FILE\s*,\s*path\s*$/);
      }
    });
  }
});
