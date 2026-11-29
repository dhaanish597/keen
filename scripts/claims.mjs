#!/usr/bin/env node
// Writes docs/claims.json from the held-out aggregate, the split manifest and the repository.
//   node scripts/claims.mjs [--heldout <file>] [--manifest <file>] [--out <file>]
//   node scripts/claims.mjs --check
// Performance claims come only from the held-out aggregate (none if the file is missing).
// Repository facts (specs, hooks, steering, agents, tools, families) are counted from files, and
// git facts (commits, per-spec tags, the commit they were computed at) from `git log`.
// Hand-entered, cited claims already in the output file are kept unchanged.
// --check writes nothing. It fails when the repository facts on file differ from the repository,
// when a number next to a `<!-- claim: id -->` marker in the docs differs from its claim, or when
// the git claims are missing. It leaves git facts out of the comparison (see lib/claims-check.mjs).
// Exit 0 done, 1 unreadable or invalid input (or, with --check, stale). Messages never include claim values from sources
// other than the files named.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildClaims } from "./lib/claims-build.mjs";
import { docMarkerProblems, staleClaimIds } from "./lib/claims-check.mjs";
import { collectGitFacts } from "./lib/git-facts.mjs";
import { collectRepoFacts } from "./lib/repo-facts.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = ["README.md", "docs/KIRO.md"];
/** Default paths hang off `root`, so a caller that names only the root gets that repository. */
function withDefaults(options) {
  const root = options.root ?? ROOT;
  return {
    heldoutPath: resolve(root, "docs/eval/heldout.json"),
    manifestPath: resolve(root, "packages/corpus/data/split-manifest.json"),
    outPath: resolve(root, "docs/claims.json"),
    docs: DOCS,
    ...options,
    root,
  };
}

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
  const { heldoutPath, manifestPath, outPath, root } = withDefaults(options);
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

function readDoc(root, file) {
  try {
    return readFileSync(join(root, file), "utf8");
  } catch {
    throw new Error(`claims: ${file} is unreadable`);
  }
}

function checkProblems(options) {
  const { heldoutPath, manifestPath, outPath, root, docs } = withDefaults(options);
  const onFile = existingClaims(outPath);
  const fresh = buildClaims({
    heldout: readJson(heldoutPath, "the heldout file"),
    manifest: readJson(manifestPath, "the split manifest"),
    existing: onFile,
    repoFacts: collectRepoFacts(root),
    gitFacts: null,
  });
  const stale = staleClaimIds(onFile, fresh.claims);
  const problems = [];
  if (stale.length > 0) problems.push(`stale claims: ${stale.join(", ")}`);
  if (!onFile.some((c) => c.id === "git.commit")) problems.push("the git claims (git.commit and the commit counts) are missing");
  for (const file of docs) problems.push(...docMarkerProblems(readDoc(root, file), onFile, file));
  return problems;
}

/** Compares docs/claims.json and the docs with the repository. Writes nothing. Returns { code, message }. */
export function runCheck(options = {}) {
  try {
    const problems = checkProblems(options);
    if (problems.length === 0) return { code: 0, message: "claims: up to date" };
    return { code: 1, message: [...problems, "Run node scripts/claims.mjs, then update the docs to the new numbers."].join("\n") };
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
  const result = args.includes("--check") ? runCheck(options) : runClaims(options);
  (result.code === 0 ? console.log : console.error)(result.message);
  process.exit(result.code);
}
