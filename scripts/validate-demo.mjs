#!/usr/bin/env node
// Validates packages/corpus/demo/demo.jsonl (replay-graveyard 1.2, 1.3): schema, SCHEMA.md rules,
// no overlap with data/all, no lexicon or prompt citing a demo id, and a lexicon-only replay that
// reaches each script's expected stage.
//   node scripts/validate-demo.mjs [--demo <file>] [--data <dir>] [--lexicon <dir>] [--prompts <dir>]
// Exit 0 when clean, 1 on any failure. Messages give file, line and rule, never turn text.
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { formatFailure } from "./lib/corpus-validate.mjs";
import { validateDemo } from "./lib/demo-validate.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENGINE_ENTRY = resolve(ROOT, "packages/engine/src/index.ts");

function argValue(args, name) {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}

async function loadEngine() {
  const engine = await import(pathToFileURL(ENGINE_ENTRY).href);
  for (const name of ["DemoScriptSchema", "estimateRunS", "DEMO_LIMITS", "initialState", "step", "redact"]) {
    if (engine[name] === undefined) throw new Error(`${name} is not exported`);
  }
  return engine;
}

async function main(args) {
  let engine;
  try {
    engine = await loadEngine();
  } catch (error) {
    console.error(`validate-demo: cannot load the engine (${String(error.message).split("\n")[0]})`);
    return 1;
  }
  const failures = validateDemo({
    demoFile: resolve(argValue(args, "--demo") ?? resolve(ROOT, "packages/corpus/demo/demo.jsonl")),
    allDir: resolve(argValue(args, "--data") ?? resolve(ROOT, "packages/corpus/data")),
    lexiconDir: resolve(argValue(args, "--lexicon") ?? resolve(ROOT, "packages/engine/lexicon")),
    promptsDir: resolve(argValue(args, "--prompts") ?? resolve(ROOT, "packages/engine/prompts")),
    engine,
    redact: engine.redact,
    count: { min: 3, max: 4 },
  });
  for (const failure of failures) console.error(formatFailure(failure));
  console.log(failures.length === 0 ? "validate-demo: ok" : `validate-demo: ${failures.length} failure(s)`);
  return failures.length === 0 ? 0 : 1;
}

process.exit(await main(process.argv.slice(2)));
