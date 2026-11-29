// Reading JSON Lines with file and line positions, and the hashes the manifest uses.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const SPLITS = ["train", "dev", "heldout"];
export const MANIFEST_NAME = "split-manifest.json";

export function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

/** The *.jsonl files of one folder, sorted by name. A missing folder has none. */
export function listJsonl(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => name.endsWith(".jsonl")).sort();
}

/**
 * Every non-final line of every *.jsonl in `<dataDir>/<split>`. Each entry is
 * `{ file, line, raw, value }`, where `file` is `<split>/<name>` and `value` is the
 * parsed JSON or `undefined` when the line is not valid JSON.
 */
export function readSplit(dataDir, split) {
  const entries = [];
  for (const name of listJsonl(join(dataDir, split))) {
    const lines = readFileSync(join(dataDir, split, name), "utf8").split("\n");
    if (lines.at(-1) === "") lines.pop();
    lines.forEach((raw, i) => entries.push({ file: `${split}/${name}`, line: i + 1, raw, value: tryParse(raw) }));
  }
  return entries;
}

function tryParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** Hash of a set of raw lines, independent of file layout: sorted, newline-joined. */
export function hashLines(rawLines) {
  return sha256([...rawLines].sort().join("\n"));
}
