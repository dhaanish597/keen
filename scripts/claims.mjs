#!/usr/bin/env node
// Writes docs/claims.json from docs/eval/heldout.json and the split manifest.
//   node scripts/claims.mjs [--heldout <file>] [--manifest <file>] [--out <file>]
// Performance claims come only from the heldout aggregate (none if the file is missing).
// Hand-entered, cited claims already in the output file are kept unchanged.
// Exit 0 done, 1 unreadable or invalid input. Messages never include claim values from sources
// other than the files named.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildClaims } from "./lib/claims-build.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULTS = {
  heldoutPath: resolve(ROOT, "docs/eval/heldout.json"),
  manifestPath: resolve(ROOT, "packages/corpus/data/split-manifest.json"),
  outPath: resolve(ROOT, "docs/claims.json"),
};

function readJson(path, label) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error(`claims: ${label} is not valid JSON`);
  }
}

function existingClaims(path) {
  const file = readJson(path, "the existing claims file");
  if (file === null) return [];
  if (!Array.isArray(file.claims)) throw new Error("claims: the existing claims file has no claims list");
  return file.claims;
}

/** Writes the claims file. Returns { code, message }. Paths are injectable for tests. */
export function runClaims(options = {}) {
  const { heldoutPath, manifestPath, outPath } = { ...DEFAULTS, ...options };
  try {
    const result = buildClaims({
      heldout: readJson(heldoutPath, "the heldout file"),
      manifest: readJson(manifestPath, "the split manifest"),
      existing: existingClaims(outPath),
    });
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`);
    return { code: 0, message: `claims: wrote ${result.claims.length} claims` };
  } catch (error) {
    return { code: 1, message: String(error.message).split("\n")[0] };
  }
}

function argValue(args, name) {
  const at = args.indexOf(name);
  return at >= 0 ? resolve(args[at + 1]) : undefined;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const given = { heldoutPath: argValue(args, "--heldout"), manifestPath: argValue(args, "--manifest"), outPath: argValue(args, "--out") };
  const options = Object.fromEntries(Object.entries(given).filter(([, v]) => v !== undefined));
  const result = runClaims(options);
  (result.code === 0 ? console.log : console.error)(result.message);
  process.exit(result.code);
}
