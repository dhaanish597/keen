#!/usr/bin/env node
// Splits packages/corpus/data/all into train, dev and heldout, once.
//   node scripts/split-corpus.mjs [--data <dir>] [--dry-run]
//   node scripts/split-corpus.mjs [--data <dir>] --datasheet   (refresh datasheet.md only)
// Exit 0 done, 1 unreadable input, 2 refusal (a split already exists, or none yet for
// --datasheet). A refusal and --dry-run write nothing. A real run also writes
// packages/corpus/datasheet.md with counts taken from the data.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ScriptSchema } from "./lib/corpus-schema.mjs";
import { renderDatasheet } from "./lib/datasheet.mjs";
import { MANIFEST_NAME, SPLITS, readSplit } from "./lib/corpus-io.mjs";
import { SPLIT_NAMES, buildManifest, splitScripts, summarize } from "./lib/split.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function parseFolder(dataDir, folder) {
  const entries = [];
  const problems = [];
  for (const { file, line, raw, value } of readSplit(dataDir, folder)) {
    const parsed = ScriptSchema.safeParse(value);
    if (parsed.success) entries.push({ ...parsed.data, raw });
    else problems.push(`${file}:${line} schema`);
  }
  return { entries, problems };
}

function existingOutput(dataDir) {
  const found = SPLITS.flatMap((split) => {
    const dir = join(dataDir, split);
    return existsSync(dir) ? readdirSync(dir).filter((name) => name !== ".gitkeep").map((n) => `${split}/${n}`) : [];
  });
  return existsSync(join(dataDir, MANIFEST_NAME)) ? [...found, MANIFEST_NAME] : found;
}

/** Output files as `{ path, content }`, one file per split and family. */
function planFiles(result, manifest) {
  const files = [];
  for (const name of SPLIT_NAMES) {
    const families = [...new Set(result[name].map((e) => e.family))].sort();
    for (const family of families) {
      const lines = result[name].filter((e) => e.family === family).map((e) => e.raw);
      files.push({ path: `${name}/${family}.jsonl`, content: `${lines.join("\n")}\n` });
    }
  }
  files.push({ path: MANIFEST_NAME, content: `${JSON.stringify(manifest, null, 2)}\n` });
  return files;
}

function write(dataDir, files) {
  for (const { path, content } of files) {
    mkdirSync(dirname(join(dataDir, path)), { recursive: true });
    writeFileSync(join(dataDir, path), content);
  }
}

function writeDatasheet(dataDir, input) {
  writeFileSync(join(dataDir, "..", "datasheet.md"), renderDatasheet(input));
}

/** Rebuilds datasheet.md from the files on disk. Never touches a split file. */
function refreshDatasheet(dataDir) {
  const manifestPath = join(dataDir, MANIFEST_NAME);
  if (!existsSync(manifestPath)) {
    console.error("split-corpus: no split yet, so there is nothing to describe. Nothing changed.");
    return 2;
  }
  const folders = ["all", ...SPLITS].map((folder) => [folder, parseFolder(dataDir, folder)]);
  const problems = folders.flatMap(([, parsed]) => parsed.problems);
  if (problems.length > 0) {
    problems.forEach((problem) => console.error(problem));
    return 1;
  }
  const [all, ...splits] = folders.map(([, parsed]) => parsed.entries);
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  writeDatasheet(dataDir, { all, splits: Object.fromEntries(SPLITS.map((name, i) => [name, splits[i]])), manifest });
  console.log("split-corpus: wrote datasheet.md");
  return 0;
}

function main(args) {
  const at = args.indexOf("--data");
  const dataDir = resolve(at >= 0 ? args[at + 1] : join(ROOT, "packages/corpus/data"));
  if (args.includes("--datasheet")) return refreshDatasheet(dataDir);
  const stray = existingOutput(dataDir);
  if (stray.length > 0) {
    console.error(`split-corpus: refusing, the split already exists (${stray.join(", ")}). Nothing changed.`);
    return 2;
  }
  const { entries, problems } = parseFolder(dataDir, "all");
  if (problems.length > 0) {
    problems.forEach((problem) => console.error(problem));
    console.error("split-corpus: data/all has unreadable lines. Run validate-corpus. Nothing changed.");
    return 1;
  }
  const result = splitScripts(entries);
  summarize(result).forEach((line) => console.log(line));
  if (args.includes("--dry-run")) return 0;
  const manifest = buildManifest(entries, result);
  write(dataDir, planFiles(result, manifest));
  writeDatasheet(dataDir, { all: entries, splits: result, manifest });
  console.log(`split-corpus: wrote ${entries.length} scripts, ${MANIFEST_NAME} and datasheet.md`);
  return 0;
}

process.exit(main(process.argv.slice(2)));
