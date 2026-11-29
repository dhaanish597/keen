// Locale checks (P21 and the pending rule). One "set" is a folder with en.json, hi.json and
// ta.json (flat key to string) and an optional pending.json: an array of "<lang>.<key>".
//   apps/web/src/locales        required
//   packages/engine/locales     checked when the folder exists (shared with the Worker)
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const LANGS = ["en", "hi", "ta"];
export const SETS = [
  { dir: "apps/web/src/locales", required: true },
  { dir: "packages/engine/locales", required: false },
];
const PLACEHOLDER = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;
const KEY = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)*$/;

export function placeholdersOf(text) {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]))].sort();
}

function readJson(path) {
  try {
    return { value: JSON.parse(readFileSync(path, "utf8")) };
  } catch {
    return { invalid: true };
  }
}

function loadLang(set, lang, errors) {
  const label = `${set.dir}/${lang}.json`;
  const path = join(set.abs, `${lang}.json`);
  if (!existsSync(path)) return void errors.push(`${label}: file is missing`);
  const { value, invalid } = readJson(path);
  if (invalid) return void errors.push(`${label}: not valid JSON`);
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return void errors.push(`${label}: must be a flat object from key to string`);
  }
  const map = new Map();
  for (const [key, text] of Object.entries(value)) {
    if (!KEY.test(key)) errors.push(`${label}: key "${key}" is not dot-separated words`);
    else if (typeof text !== "string") errors.push(`${label}: "${key}" must be a string`);
    else if (text.trim() === "") errors.push(`${label}: "${key}" is empty`);
    else map.set(key, text);
  }
  return map;
}

function compareToEnglish(set, lang, en, other, errors) {
  const label = `${set.dir}/${lang}.json`;
  for (const [key, text] of en) {
    const found = other.get(key);
    if (found === undefined) {
      errors.push(`${label}: missing key "${key}"`);
      continue;
    }
    const want = placeholdersOf(text).join(",");
    const have = placeholdersOf(found).join(",");
    if (want !== have) errors.push(`${label}: "${key}" placeholder mismatch (en {${want}}, ${lang} {${have}})`);
  }
  for (const key of other.keys()) {
    if (!en.has(key)) errors.push(`${label}: key "${key}" is not in en.json`);
  }
}

function checkPending(set, maps, errors) {
  const label = `${set.dir}/pending.json`;
  const path = join(set.abs, "pending.json");
  if (!existsSync(path)) return [];
  const { value, invalid } = readJson(path);
  if (invalid || !Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    errors.push(`${label}: must be an array of "<lang>.<key>" strings`);
    return [];
  }
  const seen = new Set();
  for (const entry of value) {
    const dot = entry.indexOf(".");
    const lang = dot < 0 ? "" : entry.slice(0, dot);
    const key = entry.slice(dot + 1);
    if (seen.has(entry)) errors.push(`${label}: duplicate entry "${entry}"`);
    seen.add(entry);
    if (lang === "en") errors.push(`${label}: "${entry}" is English; English is the source and is never pending`);
    else if (!LANGS.includes(lang)) errors.push(`${label}: "${entry}" must look like <lang>.<key>`);
    else if (!maps[lang]?.has(key)) errors.push(`${label}: "${entry}" names no such key`);
  }
  return value;
}

function checkSet(root, set, errors) {
  const abs = join(root, set.dir);
  if (!existsSync(abs)) {
    if (set.required) errors.push(`${set.dir}: folder is missing`);
    return null;
  }
  const withAbs = { ...set, abs };
  const maps = Object.fromEntries(LANGS.map((lang) => [lang, loadLang(withAbs, lang, errors)]));
  if (maps.en) {
    for (const lang of LANGS.filter((l) => l !== "en")) {
      if (maps[lang]) compareToEnglish(withAbs, lang, maps.en, maps[lang], errors);
    }
  }
  const pending = checkPending(withAbs, maps, errors);
  return { dir: set.dir, keys: maps.en ?? new Map(), pending };
}

/** Checks every locale set under `root`. `demo` also fails while any string is pending. */
export function checkLocales(root, { demo = false } = {}) {
  const errors = [];
  const found = SETS.map((set) => checkSet(root, set, errors)).filter((entry) => entry !== null);
  const owner = new Map();
  for (const entry of found) {
    for (const key of entry.keys.keys()) {
      const first = owner.get(key);
      if (first && first !== entry.dir) errors.push(`key "${key}" is defined in both ${first} and ${entry.dir}`);
      else owner.set(key, entry.dir);
    }
  }
  const pending = found.flatMap((entry) => entry.pending);
  if (demo && pending.length > 0) {
    errors.push(`demo build: ${pending.length} pending string(s) would ship: ${pending.join(", ")}`);
  }
  return { errors, pending };
}
