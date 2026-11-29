// check-fonts (calm-accessibility 3.2): P55 glyph coverage of every locale character, the size budget
// (D52), the licence beside each family, layout tables for the Indic fonts, and @font-face rules in
// index.css that match the font table (swap, unicode-range, same-origin).
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { FONTS, FONT_BUDGET_BYTES, OUTPUT_DIR, scriptOf } from "./fonts.mjs";
import { SETS } from "./locales.mjs";
import { woff2CodePoints, woff2Tables } from "./woff2.mjs";
const NEUTRAL = new Set([0x200c, 0x200d, 0x25cc]); // joiners and the dotted circle belong to the string's own script
const IGNORED = /[\s{}]/u;
const INDIC_TABLES = ["GSUB", "GPOS", "GDEF"];
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const hex = (cp) => `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
/** `{ lang, key, text }` for every value in every en, hi and ta file of both locale sets. */
export function localeValues(root) {
  const out = [];
  for (const set of SETS) {
    for (const lang of ["en", "hi", "ta"]) {
      const path = join(root, set.dir, `${lang}.json`);
      if (!existsSync(path)) continue;
      for (const [key, text] of Object.entries(readJson(path))) if (typeof text === "string") out.push({ lang, key, text });
    }
  }
  return out;
}
/** The script a character must be drawn from: neutral joiners follow the language of their string. */
function scriptFor(cp, lang) {
  if (NEUTRAL.has(cp)) return lang === "hi" ? "devanagari" : lang === "ta" ? "tamil" : "latin";
  return scriptOf(cp);
}
function loadFont(root, font) {
  const path = join(root, OUTPUT_DIR, font.dir, font.file);
  if (!existsSync(path)) return null;
  return readFileSync(path);
}
function checkFiles(root, errors) {
  const loaded = new Map();
  for (const font of FONTS) {
    const bytes = loadFont(root, font);
    if (bytes === null) { errors.push(`${OUTPUT_DIR}/${font.dir}/${font.file} is missing (run node scripts/subset-fonts.mjs)`); continue; }
    const licence = join(root, OUTPUT_DIR, font.dir, "OFL.txt");
    if (!existsSync(licence) || !/SIL OPEN FONT LICENSE/i.test(readFileSync(licence, "utf8"))) errors.push(`${OUTPUT_DIR}/${font.dir}/OFL.txt is missing or is not the OFL`);
    try {
      const tables = woff2Tables(bytes);
      const needed = font.script === "devanagari" || font.script === "tamil" || /Tiro/.test(font.family) ? INDIC_TABLES.slice(0, 2) : [];
      for (const tag of needed) if (!tables.includes(tag)) errors.push(`${font.family}: layout table ${tag} was dropped (conjuncts and vowel signs need it)`);
      loaded.set(font.id, woff2CodePoints(bytes));
    } catch (error) {
      errors.push(`${font.family}: cannot read ${font.file} (${error.message})`);
    }
  }
  return loaded;
}
/** P55: every character of every locale value has a glyph in the font assigned to its script. */
function checkCoverage(root, loaded, errors) {
  const bodyFont = Object.fromEntries(FONTS.filter((f) => f.script !== null).map((f) => [f.script, f]));
  const missing = new Map();
  for (const { lang, key, text } of localeValues(root)) {
    for (const char of text) {
      if (IGNORED.test(char)) continue;
      const cp = char.codePointAt(0);
      const font = bodyFont[scriptFor(cp, lang)];
      const glyphs = font ? loaded.get(font.id) : undefined;
      if (glyphs === undefined || glyphs.has(cp)) continue;
      const id = `${font.family} ${hex(cp)}`;
      if (!missing.has(id)) missing.set(id, `${lang}.${key}`);
    }
  }
  for (const [id, where] of missing) errors.push(`P55: ${id} is used (first in ${where}) but has no glyph in the subset`);
}
function checkBudget(root, errors, budget) {
  let total = 0;
  for (const font of FONTS) {
    const path = join(root, OUTPUT_DIR, font.dir, font.file);
    if (existsSync(path)) total += statSync(path).size;
  }
  if (total > budget) errors.push(`fonts total ${total} bytes, over the ${budget} byte budget (D52)`);
  return total;
}
function faceBlocks(css) {
  return [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => m[1]);
}
const prop = (block, name) => new RegExp(`${name}\\s*:\\s*([^;]+);`, "i").exec(block)?.[1]?.trim();
const normalizeRange = (text) => text.replace(/\s+/g, "").toUpperCase();
/** Every family has an @font-face with swap, the table's unicode-range and a same-origin file that exists. */
export function checkCss(root, errors) {
  const cssPath = join(root, "apps/web/src/index.css");
  if (!existsSync(cssPath)) return void errors.push("apps/web/src/index.css is missing");
  const css = readFileSync(cssPath, "utf8");
  const blocks = faceBlocks(css);
  for (const font of FONTS) {
    const block = blocks.find((b) => prop(b, "font-family")?.replace(/["']/g, "") === font.family);
    if (block === undefined) { errors.push(`index.css has no @font-face for ${font.family}`); continue; }
    if (prop(block, "font-display") !== "swap") errors.push(`${font.family}: @font-face must use font-display: swap`);
    const range = prop(block, "unicode-range");
    if (range === undefined || normalizeRange(range) !== normalizeRange(font.unicodeRange)) errors.push(`${font.family}: unicode-range differs from scripts/lib/fonts.mjs`);
    const url = /url\(["']?([^"')]+)["']?\)/.exec(prop(block, "src") ?? "")?.[1];
    if (url !== `/fonts/${font.dir}/${font.file}`) errors.push(`${font.family}: src must be /fonts/${font.dir}/${font.file}`);
  }
  const remote = css.match(/(?:url\(\s*["']?|@import\s+(?:url\()?\s*["']?)(?:https?:)?\/\/[^\s"')]+/g);
  if (remote !== null) errors.push(`index.css loads from another origin (R10.6): ${remote[0]}`);
}
function checkHtml(root, errors) {
  const path = join(root, "apps/web/index.html");
  if (existsSync(path) && /fonts\.(googleapis|gstatic)\.com/.test(readFileSync(path, "utf8"))) errors.push("index.html links a font from another origin (R10.6)");
}
export function checkFonts(root, { budget = FONT_BUDGET_BYTES } = {}) {
  const errors = [];
  const loaded = checkFiles(root, errors);
  checkCoverage(root, loaded, errors);
  const total = checkBudget(root, errors, budget);
  checkCss(root, errors);
  checkHtml(root, errors);
  errors.push(...checkFellUse(root).errors);
  return { errors, total };
}
/** R2.4: IM Fell English SC only on the wordmark, never in the keen card or in body text. */
export const WORDMARK_FILES = Object.freeze(["apps/web/src/station/ui/StationScreen.tsx", "apps/web/src/art/KeenMark.tsx"]);
export function checkFellUse(root) {
  const errors = [];
  const walk = (dir) => readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : /\.(tsx?|css)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
  });
  const src = join(root, "apps/web/src");
  if (!existsSync(src)) return { errors };
  for (const file of walk(src)) {
    const rel = file.slice(root.length + 1);
    if (rel === "apps/web/src/index.css") continue;
    if (/font-wordmark|font-fell|IM Fell/.test(readFileSync(file, "utf8")) && !WORDMARK_FILES.includes(rel)) errors.push(`${rel}: IM Fell English SC is for the wordmark only (R2.4)`);
  }
  return { errors };
}
