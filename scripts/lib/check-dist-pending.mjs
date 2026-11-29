// check-dist-pending (calm-accessibility 2.2, R9.2): no model-drafted Hindi or Tamil value that is
// still pending review may appear in apps/web/dist. Prints the key and the file, never the value.
//
// A locale value reaches the bundle as one whole string literal, so a value counts only when it sits
// between quote marks, backticks or tag brackets. That keeps the engine lexicon (scam phrases in
// Hindi and Tamil that contain the same common words) from raising false alarms.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
const SETS = ["apps/web/src/locales", "packages/engine/locales"];
const MIN_LENGTH = 4;
const DELIMITERS = new Set(['"', "'", "`", "<", ">"]);
const BINARY = /\.(woff2?|png|jpe?g|gif|webp|ico|mp3|ogg|wav|webm|m4a|br|gz|zip)$/i;
const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
/** `{ key: "hi.some.key", value }` for each pending entry whose value is long enough to search for. */
function pendingValues(root) {
  const found = [];
  for (const dir of SETS) {
    const pendingPath = join(root, dir, "pending.json");
    if (!existsSync(pendingPath)) continue;
    const load = (lang) => (existsSync(join(root, dir, `${lang}.json`)) ? readJson(join(root, dir, `${lang}.json`)) : {});
    const maps = { en: load("en"), hi: load("hi"), ta: load("ta") };
    for (const entry of readJson(pendingPath)) {
      const lang = entry.slice(0, entry.indexOf("."));
      const key = entry.slice(lang.length + 1);
      const value = maps[lang]?.[key];
      // A value equal to the English one (a brand name, "OTP") carries no unreviewed translation.
      if (typeof value === "string" && value !== maps.en[key] && [...value].length >= MIN_LENGTH) found.push({ key: entry, value });
    }
  }
  return found;
}
/** The raw text, its JSON-escaped form and its \uXXXX form: how a bundler may write the same string. */
function variants(value) {
  const json = JSON.stringify(value).slice(1, -1);
  const escaped = [...json].map((c) => (c.codePointAt(0) > 126 ? `\\u${c.codePointAt(0).toString(16).padStart(4, "0")}` : c)).join("");
  return [...new Set([value, json, escaped])];
}
/** True when `needle` occurs in `text` as a whole string literal. */
function occursAsLiteral(text, needle) {
  for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + 1)) {
    const before = text[at - 1];
    const after = text[at + needle.length];
    if (before !== undefined && after !== undefined && DELIMITERS.has(before) && DELIMITERS.has(after)) return true;
  }
  return false;
}
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (!BINARY.test(name)) out.push(full);
  }
  return out;
}
export function checkDistPending(root, distRel = "apps/web/dist") {
  const dist = join(root, distRel);
  if (!existsSync(dist)) return { errors: [`${distRel} is missing: run pnpm build first`] };
  const values = pendingValues(root).map((p) => ({ key: p.key, needles: variants(p.value) }));
  const errors = [];
  for (const file of walk(dist)) {
    const text = readFileSync(file, "utf8");
    for (const { key, needles } of values) {
      if (needles.some((needle) => occursAsLiteral(text, needle))) errors.push(`${relative(root, file)}: pending string "${key}" is in the build`);
    }
  }
  return { errors };
}
