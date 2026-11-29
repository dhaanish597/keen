#!/usr/bin/env node
// Writes docs/claims.json from the held-out aggregate, the split manifest and the repository.
//   node scripts/claims.mjs [--heldout <file>] [--manifest <file>] [--out <file>]
// Performance claims come only from the held-out aggregate (none if the file is missing).
// Repository facts (specs, hooks, steering, agents, tools, families) are counted from files, and
// git facts (commits, per-spec tags, the commit they were computed at) from `git log`.
// Hand-entered, cited claims already in the output file are kept unchanged.
// Exit 0 done, 1 unreadable or invalid input. Messages never include claim values from sources
// other than the files named.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildClaims } from "./lib/claims-build.mjs";
import { collectGitFacts } from "./lib/git-facts.mjs";
import { collectRepoFacts } from "./lib/repo-facts.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULTS = {
  heldoutPath: resolve(ROOT, "docs/eval/heldout.json"),
  manifestPath: resolve(ROOT, "packages/corpus/data/split-manifest.json"),
  outPath: resolve(ROOT, "docs/claims.json"),
  root: ROOT,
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

/** Facts are collected from `root` unless the caller passes them (or null to leave them out). */
function factsFor(options, root) {
  return {
    repoFacts: options.repoFacts === undefined ? collectRepoFacts(root) : options.repoFacts,
    gitFacts: options.gitFacts === undefined ? collectGitFacts(root) : options.gitFacts,
  };
}

/** Writes the claims file. Returns { code, message }. Paths and facts are injectable for tests. */
export function runClaims(options = {}) {
  const { heldoutPath, manifestPath, outPath, root } = { ...DEFAULTS, ...options };
  try {
    const result = buildClaims({
      heldout: readJson(heldoutPath, "the heldout file"),
      manifest: readJson(manifestPath, "the split manifest"),
      existing: existingClaims(outPath),
      ...factsFor(options, root),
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
