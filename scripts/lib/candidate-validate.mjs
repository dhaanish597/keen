// Validation of packages/corpus/candidates (requirements 10.6 and 10.7). Pure over two folders:
// returns failures as `{ file, line, rule, detail? }`. A failure never holds turn text, and
// overlap with data/all/ is checked by hash only.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { MIN_OVERLAP_WORDS, makeCandidateSchema } from "./candidate-schema.mjs";
import { checkScript, describeIssues } from "./corpus-schema.mjs";
export { formatFailure } from "./corpus-validate.mjs";
const SKIPPED_RULES = new Set(["id-mismatch"]); // candidate ids are `cand-...`, not `<family>-<lang>-<nn>`
function jsonlFiles(dir, prefix = "") {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap((entry) => {
      const name = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
      if (entry.isDirectory()) return jsonlFiles(join(dir, entry.name), name);
      return entry.name.endsWith(".jsonl") ? [name] : [];
    });
}
function readLines(path) {
  const lines = readFileSync(path, "utf8").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}
function tryParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}
/** Lower case, letters and digits only, single spaces: "Okay, thanks!" and "okay thanks" agree. */
export function normaliseTurn(text) {
  return text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
}
export function turnHash(text) {
  const normal = normaliseTurn(text);
  if (normal.split(" ").length < MIN_OVERLAP_WORDS) return null;
  return createHash("sha256").update(normal).digest("hex");
}
function corpusHashes(dataDir) {
  const hashes = new Set();
  for (const name of jsonlFiles(join(dataDir, "all"))) {
    for (const raw of readLines(join(dataDir, "all", name))) {
      for (const turn of tryParse(raw)?.turns ?? []) {
        const hash = typeof turn?.text === "string" ? turnHash(turn.text) : null;
        if (hash !== null) hashes.add(hash);
      }
    }
  }
  return hashes;
}
function checkLine({ file, line, raw }, schema, redact, corpus) {
  const value = tryParse(raw);
  if (value === undefined) return [{ file, line, rule: "json-parse" }];
  const parsed = schema.safeParse(value);
  if (!parsed.success) return [{ file, line, rule: "schema", detail: describeIssues(parsed.error).join("; ") }];
  const rules = checkScript(parsed.data, redact).filter((rule) => !SKIPPED_RULES.has(rule));
  const overlaps = parsed.data.turns.some((turn) => corpus.has(turnHash(turn.text)));
  return [...rules, ...(overlaps ? ["overlaps-corpus"] : [])].map((rule) => ({ file, line, rule }));
}
function duplicateIds(rows) {
  const seen = new Set();
  const failures = [];
  for (const { file, line, raw } of rows) {
    const id = tryParse(raw)?.id;
    if (typeof id !== "string") continue;
    if (seen.has(id)) failures.push({ file, line, rule: "duplicate-id" });
    seen.add(id);
  }
  return failures;
}
/**
 * @param {{ candidatesDir: string, dataDir: string, redact: (text: string) => string, signalTypes: readonly string[] }} options
 * @returns {{ file: string, line?: number, rule: string, detail?: string }[]}
 */
export function validateCandidates({ candidatesDir, dataDir, redact, signalTypes }) {
  const schema = makeCandidateSchema(signalTypes);
  const rows = jsonlFiles(candidatesDir).flatMap((file) =>
    readLines(join(candidatesDir, file)).map((raw, i) => ({ file, line: i + 1, raw })),
  );
  const corpus = rows.length === 0 ? new Set() : corpusHashes(dataDir);
  return [...rows.flatMap((row) => checkLine(row, schema, redact, corpus)), ...duplicateIds(rows)];
}
