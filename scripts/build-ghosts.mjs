#!/usr/bin/env node
// Builds apps/web/src/rehearsal/ghosts.json from data/train only (replay-graveyard 10.2).
//   node scripts/build-ghosts.mjs [--data <dir>] [--out <file>] [--check]
// --check writes nothing: exit 1 when the file is missing, stale, or names an id that is not in train.
// Exit 0 done, 1 check failed, 2 usage. Messages give ids, never turn text. dev and heldout are never opened.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readSplit } from "./lib/corpus-io.mjs";
import { buildGhosts, checkGhosts } from "./lib/ghosts.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const KNOWN = new Set(["--data", "--out", "--check"]);
const argValue = (args, name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);

function readCurrent(out) {
  try {
    return existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null;
  } catch {
    return null;
  }
}

function check(out, built, trainIds) {
  const current = readCurrent(out);
  if (current === null) return ["ghosts.json is missing or not JSON; run node scripts/build-ghosts.mjs"];
  const problems = checkGhosts(current, trainIds).map((f) => `${f.rule}${f.detail === undefined ? "" : ` ${f.detail}`}`);
  if (problems.length === 0 && JSON.stringify(current) !== JSON.stringify(built)) problems.push("ghosts.json is stale; run node scripts/build-ghosts.mjs");
  return problems;
}

function main(args) {
  const bad = args.filter((a) => a.startsWith("--") && !KNOWN.has(a));
  if (bad.length > 0) return (console.error(`build-ghosts: unknown option ${bad[0]}`), 2);
  const dataDir = resolve(argValue(args, "--data") ?? resolve(ROOT, "packages/corpus/data"));
  const out = resolve(argValue(args, "--out") ?? resolve(ROOT, "apps/web/src/rehearsal/ghosts.json"));
  const train = readSplit(dataDir, "train");
  const built = buildGhosts(train);
  if (args.includes("--check")) {
    const problems = check(out, built, new Set(train.map((e) => e.value?.id).filter(Boolean)));
    for (const problem of problems) console.error(`build-ghosts: ${problem}`);
    console.log(problems.length === 0 ? "build-ghosts: ok" : `build-ghosts: ${problems.length} problem(s)`);
    return problems.length === 0 ? 0 : 1;
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `${JSON.stringify(built, null, 2)}\n`);
  console.log(`build-ghosts: wrote ${built.ghosts.length} ghost(s) from train`);
  return 0;
}

process.exit(main(process.argv.slice(2)));
