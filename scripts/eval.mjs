#!/usr/bin/env node
// Replays corpus scripts through the engine and writes docs/eval/<split>.json.
//   node scripts/eval.mjs --split <train|dev|heldout> [--data <dir>] [--out <dir>] [--runs <file>]
// Exit 0 done, 1 invalid input or usage, 2 refusal (heldout run cap reached, uncommitted
// changes in packages/engine, or a missing or unreadable run log). Messages give file, line
// and rule, never turn text.
//
// A heldout run is recorded in docs/eval/heldout-runs.json BEFORE any heldout file is read,
// and only aggregate metrics are written. Run it at most three times, from a clean tree.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ScriptSchema, describeIssues } from "./lib/corpus-schema.mjs";
import { SPLITS, hashLines, readSplit } from "./lib/corpus-io.mjs";
import { WINDOW_TURNS, aggregate, scoreScript, simulateScript } from "./lib/eval-metrics.mjs";

export const MAX_HELDOUT_RUNS = 3;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENGINE_ENTRY = resolve(ROOT, "packages/engine/src/index.ts");
const LEXICON_DIR = resolve(ROOT, "packages/engine/lexicon");
const DEFAULTS = {
  dataDir: resolve(ROOT, "packages/corpus/data"),
  outDir: resolve(ROOT, "docs/eval"),
  runsPath: resolve(ROOT, "docs/eval/heldout-runs.json"),
};

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

/** Hash of every lexicon and weights file, so a run says which configuration it measured. */
export function hashConfig(dir = LEXICON_DIR) {
  const names = readdirSync(dir).filter((n) => n.endsWith(".json")).sort();
  return sha256(names.map((n) => `${n}\n${readFileSync(join(dir, n), "utf8")}`).join("\n"));
}

function git(args) {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

const defaultGit = {
  head: () => git(["rev-parse", "--short", "HEAD"]),
  engineDirty: () => git(["status", "--porcelain", "--", "packages/engine"]).length > 0,
};

async function loadEngine() {
  const { initialState, step } = await import(pathToFileURL(ENGINE_ENTRY).href);
  return { initialState, step };
}

function readRuns(path) {
  if (!existsSync(path)) return null;
  try {
    const log = JSON.parse(readFileSync(path, "utf8"));
    return Array.isArray(log.runs) ? log : null;
  } catch {
    return null;
  }
}

function refuse(message) {
  return { code: 2, message };
}

/** Checks of the heldout guard, in order. Returns a refusal, or the log to extend. */
function heldoutGate(deps) {
  const log = readRuns(deps.runsPath);
  if (log === null) return refuse("heldout-runs.json is missing or unreadable; restore it from git");
  if (log.runs.length >= MAX_HELDOUT_RUNS) return refuse(`heldout has already been run ${log.runs.length} times`);
  if (deps.git.engineDirty()) return refuse("packages/engine has uncommitted changes; commit them first");
  return { log };
}

function recordRun(deps, log) {
  const run = { run: log.runs.length + 1, at: deps.clock(), commit: deps.git.head(), configSha256: deps.configHash() };
  const next = { maxRuns: MAX_HELDOUT_RUNS, runs: [...log.runs, run] };
  mkdirSync(dirname(deps.runsPath), { recursive: true });
  writeFileSync(deps.runsPath, `${JSON.stringify(next, null, 2)}\n`);
  return run;
}

function parseScripts(entries) {
  const scripts = [];
  const problems = [];
  for (const { file, line, value } of entries) {
    const parsed = ScriptSchema.safeParse(value);
    if (parsed.success) scripts.push(parsed.data);
    else problems.push(`${file}:${line} schema ${describeIssues(parsed.error).join(", ")}`);
  }
  return { scripts, problems };
}

function summarise(split, entries, scripts, deps, extra) {
  const scores = scripts.map((script) => scoreScript(script, simulateScript(script, deps.engine)));
  return {
    split,
    scripts: scripts.length,
    window: WINDOW_TURNS,
    configSha256: deps.configHash(),
    dataSha256: hashLines(entries.map((e) => e.raw)),
    ...extra,
    ...aggregate(scores),
    scores,
  };
}

function writeOutput(deps, split, output) {
  mkdirSync(deps.outDir, { recursive: true });
  writeFileSync(join(deps.outDir, `${split}.json`), `${JSON.stringify(output, null, 2)}\n`);
}

/** Runs one split. Returns { code, message? }. All inputs are injectable for tests. */
export async function runEval(options) {
  const deps = { git: defaultGit, clock: () => new Date().toISOString(), configHash: hashConfig, readSplit, ...DEFAULTS, ...options };
  const { split } = deps;
  if (!SPLITS.includes(split)) return { code: 1, message: `unknown split; use one of ${SPLITS.join(", ")}` };
  let run = null;
  if (split === "heldout") {
    const gate = heldoutGate(deps);
    if (gate.code !== undefined) return gate;
    run = recordRun(deps, gate.log);
  }
  const entries = deps.readSplit(deps.dataDir, split);
  const { scripts, problems } = parseScripts(entries);
  if (problems.length > 0) return { code: 1, message: problems.join("\n") };
  const summary = summarise(split, entries, scripts, deps, run === null ? {} : { runs: run.run });
  const { scores, ...metrics } = summary;
  writeOutput(deps, split, split === "heldout" ? metrics : { ...metrics, records: scores });
  return { code: 0, message: `eval ${split}: ${scripts.length} scripts` };
}

function argValue(args, name) {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}

async function main(args) {
  const options = { split: argValue(args, "--split") };
  for (const [flag, key] of [["--data", "dataDir"], ["--out", "outDir"], ["--runs", "runsPath"]]) {
    const value = argValue(args, flag);
    if (value !== undefined) options[key] = resolve(value);
  }
  if (!SPLITS.includes(options.split)) {
    console.error(`eval: --split must be one of ${SPLITS.join(", ")}`);
    return 1;
  }
  const result = await runEval({ ...options, engine: await loadEngine() });
  (result.code === 0 ? console.log : console.error)(result.message);
  return result.code;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main(process.argv.slice(2)));
}
