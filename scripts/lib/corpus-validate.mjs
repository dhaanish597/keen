// Corpus_Validator (Requirement 10). Pure over a data folder: returns failures as
// `{ file, line, rule, detail? }`. A failure never holds turn text.
import { ScriptSchema, checkScript, describeIssues } from "./corpus-schema.mjs";
import { SPLITS, readSplit } from "./corpus-io.mjs";
import { validateLexiconSources } from "./corpus-lexicon.mjs";
import { validateSplits } from "./corpus-manifest.mjs";

export const FOLDERS = ["all", ...SPLITS];

export function formatFailure({ file, line, rule, detail }) {
  const where = line === undefined ? file : `${file}:${line}`;
  return detail === undefined ? `${where} ${rule}` : `${where} ${rule} (${detail})`;
}

function checkEntry(entry, redact) {
  const { file, line, value } = entry;
  if (value === undefined) return [{ file, line, rule: "json-parse" }];
  const parsed = ScriptSchema.safeParse(value);
  if (!parsed.success) {
    return [{ file, line, rule: "schema", detail: describeIssues(parsed.error).join("; ") }];
  }
  return checkScript(parsed.data, redact).map((rule) => ({ file, line, rule }));
}

function duplicateIds(entries) {
  const seen = new Set();
  const failures = [];
  for (const { file, line, value } of entries) {
    const id = value?.id;
    if (typeof id !== "string") continue;
    if (seen.has(id)) failures.push({ file, line, rule: "duplicate-id" });
    seen.add(id);
  }
  return failures;
}

/** Per-script rules (R10.1) and duplicate ids for one folder of the data directory. */
export function validateFolder(dataDir, folder, redact) {
  const entries = readSplit(dataDir, folder);
  const perLine = entries.flatMap((entry) => checkEntry(entry, redact));
  return [...perLine, ...duplicateIds(entries)];
}

/**
 * @param {{ dataDir: string, redact: (text: string) => string, lexiconDir?: string }} options
 * @returns {{ file: string, line?: number, rule: string, detail?: string }[]}
 */
export function validateCorpus({ dataDir, redact, lexiconDir }) {
  const perFolder = FOLDERS.flatMap((folder) => validateFolder(dataDir, folder, redact));
  return [...perFolder, ...validateSplits(dataDir), ...validateLexiconSources(dataDir, lexiconDir)];
}
