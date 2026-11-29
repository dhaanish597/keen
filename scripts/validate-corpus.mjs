#!/usr/bin/env node
// Validates packages/corpus/data against SCHEMA.md and the split manifest.
//   node scripts/validate-corpus.mjs [--data <dir>] [--skip-redact]
// Exit 0 when clean, 1 on any failure. Messages give file, line and rule, never text.
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { formatFailure, validateCorpus } from "./lib/corpus-validate.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REDACT_MODULE = resolve(ROOT, "packages/engine/src/redaction/redact.ts");

async function loadRedact() {
  const module = await import(pathToFileURL(REDACT_MODULE).href);
  if (typeof module.redact !== "function") throw new Error("redact is not exported");
  return module.redact;
}

function argValue(args, name) {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}

async function main(args) {
  const dataDir = resolve(argValue(args, "--data") ?? resolve(ROOT, "packages/corpus/data"));
  let redact;
  if (args.includes("--skip-redact")) {
    console.warn("validate-corpus: --skip-redact given, the redaction-changes rule is NOT checked");
    redact = (text) => text;
  } else {
    try {
      redact = await loadRedact();
    } catch (error) {
      console.error(`validate-corpus: cannot load redact from the engine (${String(error.message).split("\n")[0]})`);
      return 1;
    }
  }
  const failures = validateCorpus({ dataDir, redact, lexiconDir: resolve(ROOT, "packages/engine/lexicon") });
  for (const failure of failures) console.error(formatFailure(failure));
  console.log(failures.length === 0 ? "validate-corpus: ok" : `validate-corpus: ${failures.length} failure(s)`);
  return failures.length === 0 ? 0 : 1;
}

process.exit(await main(process.argv.slice(2)));
