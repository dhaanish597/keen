#!/usr/bin/env node
// Enforces the structure rules: source files <= 300 lines, functions <= 40
// lines. Test files get the file limit only. Generated .d.ts files are skipped.
//   node scripts/check-size.mjs            check every committable file
//   node scripts/check-size.mjs --changed  check files changed against HEAD
import { existsSync, readFileSync } from "node:fs";
import { changedFiles, committableFiles } from "./lib/git-files.mjs";

let parseSync;
try {
  ({ parseSync } = await import("oxc-parser"));
} catch (error) {
  console.error(
    `check-size: oxc-parser could not load its native binding under ${process.execPath} ` +
      `(${String(error.message).split("\n")[0]}). Use a Node build that allows native addons ` +
      "(for example ~/.local/bin/node first on PATH).",
  );
  process.exit(1);
}

const MAX_FILE_LINES = 300;
const MAX_FUNCTION_LINES = 40;
const CODE_FILE = /\.(ts|tsx|mjs|js)$/;
const SKIP = [/\.d\.ts$/, /(^|\/)node_modules\//, /(^|\/)dist\//];
const TEST_FILE = /(\.test\.|\.spec\.|(^|\/)tests?\/)/;
const FUNCTION_TYPES = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"]);

function lineStarts(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) if (text[i] === "\n") starts.push(i + 1);
  return starts;
}

function lineOf(starts, offset) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (starts[mid] <= offset) low = mid;
    else high = mid - 1;
  }
  return low + 1;
}

function collectFunctions(node, found = []) {
  if (Array.isArray(node)) {
    for (const child of node) collectFunctions(child, found);
  } else if (node && typeof node === "object") {
    if (FUNCTION_TYPES.has(node.type)) found.push(node);
    for (const [key, value] of Object.entries(node)) {
      if (key !== "parent" && value && typeof value === "object") collectFunctions(value, found);
    }
  }
  return found;
}

function functionViolations(path, text) {
  const { program, errors } = parseSync(path, text);
  if (errors.length > 0) return [`${path}: could not parse (${errors[0].message})`];
  const starts = lineStarts(text);
  return collectFunctions(program)
    .map((fn) => ({ fn, lines: lineOf(starts, fn.end) - lineOf(starts, fn.start) + 1 }))
    .filter(({ lines }) => lines > MAX_FUNCTION_LINES)
    .map(({ fn, lines }) => {
      const name = fn.id?.name ?? "anonymous function";
      return `${path}:${lineOf(starts, fn.start)}: ${name} is ${lines} lines (max ${MAX_FUNCTION_LINES})`;
    });
}

function checkFile(path) {
  const text = readFileSync(path, "utf8");
  const lineCount = text.endsWith("\n") ? text.split("\n").length - 1 : text.split("\n").length;
  const problems = [];
  if (lineCount > MAX_FILE_LINES) problems.push(`${path}: ${lineCount} lines (max ${MAX_FILE_LINES})`);
  if (!TEST_FILE.test(path)) problems.push(...functionViolations(path, text));
  return problems;
}

const candidates = process.argv.includes("--changed") ? changedFiles() : committableFiles();
const files = candidates.filter(
  (path) => CODE_FILE.test(path) && !SKIP.some((re) => re.test(path)) && existsSync(path),
);
const problems = files.flatMap(checkFile);
if (problems.length > 0) {
  console.error(`check-size: ${problems.length} problem(s)`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log(`check-size: ${files.length} file(s) within limits`);
