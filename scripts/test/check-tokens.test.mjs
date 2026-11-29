// calm-accessibility 1.1 (R2.2): check-tokens fails on a colour literal in apps/web/src outside index.css.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { checkTokens } from "../lib/check-tokens.mjs";
const made = [];
afterEach(() => {
  while (made.length > 0) rmSync(made.pop(), { recursive: true, force: true });
});
function repo(files) {
  const root = mkdtempSync(join(tmpdir(), "tokens-"));
  made.push(root);
  for (const [name, text] of Object.entries(files)) {
    const path = join(root, "apps/web/src", name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
  return root;
}
const errorsOf = (files) => checkTokens(repo(files)).errors.join("\n");
describe("check-tokens", () => {
  test("fails on a hex literal in a .tsx fixture, and names file and line", () => {
    const out = errorsOf({ "a/Bad.tsx": 'export const A = () => <p style={{ color: "#ff0000" }}>x</p>;\n' });
    expect(out).toContain("apps/web/src/a/Bad.tsx:1");
    expect(out).toContain("#ff0000");
  });
  test.each([
    ["short hex", 'const c = "#fff";'],
    ["hex with alpha", 'const c = "#ffffff80";'],
    ["rgb()", 'const c = "rgb(1, 2, 3)";'],
    ["rgba()", 'const c = "rgba(1, 2, 3, .5)";'],
    ["hsl()", 'const c = "hsl(10 20% 30%)";'],
    ["oklch()", 'const c = "oklch(0.5 0.1 20)";'],
  ])("fails on %s", (_name, code) => {
    expect(errorsOf({ "x.ts": `${code}\n` })).not.toBe("");
  });
  test("fails on a literal in a css file other than index.css", () => {
    expect(errorsOf({ "seance/s.css": ".a { color: #000; }\n" })).toContain("seance/s.css:1");
  });
  test("passes on semantic tokens, var() and colour-mix()", () => {
    const ok = 'const c = "var(--color-surface)"; const d = "color-mix(in srgb, var(--color-bone) 10%, transparent)"; const cls = "bg-paper text-ink";\n';
    expect(errorsOf({ "ok.tsx": ok })).toBe("");
  });
  test("ignores index.css, test files, comments, URL fragments and element ids", () => {
    expect(
      errorsOf({
        "index.css": ":root { --color-x: #ffffff; }\n",
        "a.test.ts": 'const c = "#ff0000";\n',
        "b.ts": '// colour #ff0000 is banned\nconst url = "/seance/x#t=abc123"; const id = "#root"; /* #fff */\n',
      }),
    ).toBe("");
  });
  test("the real source tree is clean", () => {
    expect(checkTokens(resolve(import.meta.dirname, "../..")).errors).toEqual([]);
  });
});
