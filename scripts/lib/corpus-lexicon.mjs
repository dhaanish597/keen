// Lexicon source check (Requirements 2.1, 10.1): every `sources` entry of a lexicon
// file is "hand" or the id of a script in data/train. Only train is read, so a lexicon
// can never cite dev or heldout.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { readSplit } from "./corpus-io.mjs";

export const HAND = "hand";
const SourcesSchema = z.array(z.string());

function trainIds(dataDir) {
  return new Set(readSplit(dataDir, "train").map((e) => e.value?.id).filter((id) => typeof id === "string"));
}

function readLexicon(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

function checkFile(file, content, train) {
  if (content === undefined) return [{ file, rule: "lexicon-source", detail: "not JSON" }];
  if (content === null || typeof content !== "object" || !("sources" in content)) return [];
  const parsed = SourcesSchema.safeParse(content.sources);
  if (!parsed.success) return [{ file, rule: "lexicon-source", detail: "sources is not a list of strings" }];
  return parsed.data.flatMap((id, i) =>
    id === HAND || train.has(id) ? [] : [{ file, rule: "lexicon-source", detail: `sources.${i}` }],
  );
}

/** Failures for the lexicon files in `lexiconDir`. A missing folder has none. */
export function validateLexiconSources(dataDir, lexiconDir) {
  if (lexiconDir === undefined || !existsSync(lexiconDir)) return [];
  const train = trainIds(dataDir);
  const names = readdirSync(lexiconDir).filter((name) => name.endsWith(".json")).sort();
  return names.flatMap((name) => checkFile(`lexicon/${name}`, readLexicon(join(lexiconDir, name)), train));
}
