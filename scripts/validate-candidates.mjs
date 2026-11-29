#!/usr/bin/env node
// Validates packages/corpus/candidates against CandidateScriptSchema and the content rules.
//   node scripts/validate-candidates.mjs [--candidates <dir>] [--data <dir>] [--skip-redact]
// Exit 0 when clean (also when the folder holds no .jsonl), 1 on any failure. Messages give
// file, line and rule, never turn text.
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { formatFailure, validateCandidates } from "./lib/candidate-validate.mjs";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENGINE_ENTRY = resolve(ROOT, "packages/engine/src/index.ts");
function argValue(args, name) {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}
async function loadEngine() {
  const engine = await import(pathToFileURL(ENGINE_ENTRY).href);
  if (typeof engine.redact !== "function" || !Array.isArray(engine.SIGNAL_TYPES)) throw new Error("engine exports are missing");
  return engine;
}
async function main(args) {
  const candidatesDir = resolve(argValue(args, "--candidates") ?? resolve(ROOT, "packages/corpus/candidates"));
  const dataDir = resolve(argValue(args, "--data") ?? resolve(ROOT, "packages/corpus/data"));
  let engine;
  try {
    engine = await loadEngine();
  } catch (error) {
    console.error(`validate-candidates: cannot load the engine (${String(error.message).split("\n")[0]})`);
    return 1;
  }
  const skip = args.includes("--skip-redact");
  if (skip) console.warn("validate-candidates: --skip-redact given, the redaction-changes rule is NOT checked");
  const redact = skip ? (text) => text : engine.redact;
  const failures = validateCandidates({ candidatesDir, dataDir, redact, signalTypes: engine.SIGNAL_TYPES });
  for (const failure of failures) console.error(formatFailure(failure));
  console.log(failures.length === 0 ? "validate-candidates: ok" : `validate-candidates: ${failures.length} failure(s)`);
  return failures.length === 0 ? 0 : 1;
}
process.exit(await main(process.argv.slice(2)));
