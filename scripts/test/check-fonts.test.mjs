// calm-accessibility 3.2 (R10.2 to R10.6, P55): check-fonts on fixture repos and on the real one.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { checkFellUse, checkFonts, localeValues } from "../lib/check-fonts.mjs";
import { FONTS, FONT_BUDGET_BYTES, OUTPUT_DIR, inRanges, parseRanges } from "../lib/fonts.mjs";
import { buildWoff2 } from "./helpers/woff2-fixture.mjs";
const REAL = resolve(import.meta.dirname, "../..");
const made = [];
afterEach(() => {
  while (made.length > 0) rmSync(made.pop(), { recursive: true, force: true });
});
const codePointsOf = (font) => {
  const out = [];
  for (const [lo, hi] of parseRanges(font.unicodeRange)) for (let c = lo; c <= hi; c += 1) out.push(c);
  return out;
};
const faceCss = (font, over = {}) => `@font-face {
  font-family: "${font.family}";
  src: url("${over.src ?? `/fonts/${font.dir}/${font.file}`}") format("woff2");
  font-weight: ${font.weight};
  font-display: ${over.display ?? "swap"};
  unicode-range: ${over.range ?? font.unicodeRange};
}\n`;
const OFL = "SIL OPEN FONT LICENSE Version 1.1\n";
/** A repo whose fonts have exactly the glyphs of their unicode-range, unless `drop` removes some. */
function repo({ locales = { en: { a: "Hello {name}" }, hi: { a: "नमस्ते" }, ta: { a: "வணக்கம்" } }, drop = {}, omit = [], skipOfl = [], css = null, tables = ["GSUB", "GPOS"], html = "<html></html>" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "fonts-"));
  made.push(root);
  const put = (rel, data) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), data); };
  for (const [lang, map] of Object.entries(locales)) put(`apps/web/src/locales/${lang}.json`, JSON.stringify(map));
  for (const font of FONTS) {
    if (omit.includes(font.id)) continue;
    const dropped = new Set(drop[font.id] ?? []);
    put(`${OUTPUT_DIR}/${font.dir}/${font.file}`, buildWoff2(codePointsOf(font).filter((c) => !dropped.has(c)), { tables }));
    if (!skipOfl.includes(font.id)) put(`${OUTPUT_DIR}/${font.dir}/OFL.txt`, OFL);
  }
  put("apps/web/src/index.css", css ?? FONTS.map((f) => faceCss(f)).join("\n"));
  put("apps/web/index.html", html);
  return root;
}
const text = (r) => r.errors.join("\n");
describe("check-fonts on fixtures", () => {
  test("passes when every font has its files, licence, layout tables, glyphs and @font-face", () => {
    expect(checkFonts(repo()).errors).toEqual([]);
  });
  test("P55: reports a Hindi character with no glyph in Noto Sans Devanagari, naming the font, code point and key", () => {
    const out = text(checkFonts(repo({ drop: { notosansdevanagari: [0x0928] } })));
    expect(out).toContain("P55");
    expect(out).toContain("Noto Sans Devanagari U+0928");
    expect(out).toContain("hi.a");
  });
  test("P55: reports a Tamil character and a Latin character with no glyph", () => {
    expect(text(checkFonts(repo({ drop: { notosanstamil: [0x0bb5] } })))).toContain("Noto Sans Tamil U+0BB5");
    const out = text(checkFonts(repo({ locales: { en: { a: "Café" }, hi: { a: "x" }, ta: { a: "y" } }, drop: { atkinsonnext: [0xe9] } })));
    expect(out).toContain("Atkinson Hyperlegible Next U+00E9");
  });
  test("P55: ignores whitespace and the braces of a placeholder, and takes a joiner from its string's script", () => {
    const locales = { en: { a: "Hello {name}\n" }, hi: { a: "क्\u200dष {n}" }, ta: { a: "க\u200cஷ" } };
    expect(checkFonts(repo({ locales, drop: { atkinsonnext: [0x7b, 0x7d, 0x200c, 0x200d] } })).errors).toEqual([]);
    expect(text(checkFonts(repo({ locales, drop: { notosansdevanagari: [0x200d] } })))).toContain("U+200D");
  });
  test("fails above the size budget and says by how much it is over", () => {
    const out = text(checkFonts(repo(), { budget: 100 }));
    expect(out).toMatch(/fonts total \d+ bytes, over the 100 byte budget/);
  });
  test("fails when a woff2 file, an OFL.txt or a layout table is missing", () => {
    expect(text(checkFonts(repo({ omit: ["tirotamil"] })))).toContain("TiroTamil.woff2 is missing");
    expect(text(checkFonts(repo({ skipOfl: ["imfellenglishsc"] })))).toContain("im-fell-english-sc/OFL.txt");
    expect(text(checkFonts(repo({ tables: [] })))).toContain("layout table GSUB was dropped");
  });
  test("fails on an @font-face without swap, with the wrong unicode-range, or with the wrong file", () => {
    const base = (over) => FONTS.map((f) => faceCss(f, f.id === "tirotamil" ? over : {})).join("\n");
    expect(text(checkFonts(repo({ css: base({ display: "block" }) })))).toContain("font-display: swap");
    expect(text(checkFonts(repo({ css: base({ range: "U+0020-007E" }) })))).toContain("unicode-range differs");
    expect(text(checkFonts(repo({ css: base({ src: "/fonts/x.woff2" }) })))).toContain("src must be /fonts/tiro-tamil/TiroTamil.woff2");
    expect(text(checkFonts(repo({ css: "body{}" })))).toContain("no @font-face for Tiro Tamil");
  });
  test("fails on a font loaded from another origin (R10.6)", () => {
    const css = FONTS.map((f) => faceCss(f)).join("\n") + '@import url("https://fonts.googleapis.com/css2?family=Inter");\n';
    expect(text(checkFonts(repo({ css })))).toContain("another origin");
    expect(text(checkFonts(repo({ html: '<link href="https://fonts.gstatic.com/x">' })))).toContain("index.html links a font from another origin");
  });
});
describe("check-fonts on this repo", () => {
  const result = checkFonts(REAL);
  test("every locale character is covered, the files and licences exist, and the CSS matches (P55)", () => {
    expect(result.errors).toEqual([]);
  });
  test("the total is within the D52 budget of 400 KB", () => {
    expect(FONT_BUDGET_BYTES).toBe(400_000);
    expect(result.total).toBeGreaterThan(0);
    expect(result.total).toBeLessThanOrEqual(FONT_BUDGET_BYTES);
  });
  test("the locale files have characters in all three scripts, so P55 is not vacuous", () => {
    const scripts = new Set();
    for (const { text: value } of localeValues(REAL)) for (const ch of value) {
      const cp = ch.codePointAt(0);
      if (inRanges([[0x900, 0x97f]], cp)) scripts.add("devanagari");
      else if (inRanges([[0xb80, 0xbff]], cp)) scripts.add("tamil");
      else if (inRanges([[0x41, 0x5a]], cp)) scripts.add("latin");
    }
    expect([...scripts].sort()).toEqual(["devanagari", "latin", "tamil"]);
  });
  test("each family folder holds an OFL.txt (R10.1)", () => {
    for (const font of FONTS) expect(readFileSync(join(REAL, OUTPUT_DIR, font.dir, "OFL.txt"), "utf8")).toMatch(/SIL OPEN FONT LICENSE/i);
  });
});
describe("IM Fell English SC use (R2.4)", () => {
  const withSource = (files) => {
    const root = repo();
    for (const [rel, text] of Object.entries(files)) { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), text); }
    return root;
  };
  test("is allowed on the station wordmark and nowhere else, the keen card included", () => {
    expect(checkFellUse(withSource({ "apps/web/src/station/ui/StationScreen.tsx": '<h1 className="font-wordmark">' })).errors).toEqual([]);
    const bad = text(checkFellUse(withSource({ "apps/web/src/keen/KeenCard.tsx": '<h2 className="font-wordmark">', "apps/web/src/a/Body.tsx": 'style={{ fontFamily: "IM Fell English SC" }}' })));
    expect(bad).toContain("keen/KeenCard.tsx");
    expect(bad).toContain("a/Body.tsx");
  });
  test("this repo uses it only on the wordmark", () => {
    expect(checkFellUse(REAL).errors).toEqual([]);
  });
});
