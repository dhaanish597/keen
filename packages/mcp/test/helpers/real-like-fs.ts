// A recording fake file system filled with the real lexicon, train, dev and manifest files,
// plus sentinel files in heldout/ and all/ that no tool may ever return.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createRepoReader } from "../../src/repo-reader.ts";
import type { ServerDeps } from "../../src/server.ts";
import { DATA, LEX, ROOT } from "./allowlist.ts";
import { createFakeFs, type FakeFs } from "./fake-fs.ts";
export const SENTINEL = "SENTINEL-NEVER-RETURNED";
const REAL = join(import.meta.dirname, "..", "..", "..", "..");
function loadDir(realDir: string, fakeDir: string, files: Record<string, string>): void {
  for (const name of readdirSync(realDir)) {
    if (name.endsWith(".json") || name.endsWith(".jsonl")) files[`${fakeDir}/${name}`] = readFileSync(join(realDir, name), "utf8");
  }
}
export function realLikeFiles(): Record<string, string> {
  const files: Record<string, string> = {};
  loadDir(join(REAL, "packages", "engine", "lexicon"), LEX, files);
  for (const split of ["train", "dev"]) loadDir(join(REAL, "packages", "corpus", "data", split), `${DATA}/${split}`, files);
  files[`${DATA}/split-manifest.json`] = readFileSync(join(REAL, "packages", "corpus", "data", "split-manifest.json"), "utf8");
  files[`${DATA}/heldout/a.jsonl`] = SENTINEL;
  files[`${DATA}/all/a.jsonl`] = SENTINEL;
  return files;
}
const FILES = realLikeFiles();
export function realLikeFs(): FakeFs {
  return createFakeFs(FILES);
}
export function realLikeDeps(fs: FakeFs = realLikeFs()): ServerDeps {
  return { repo: createRepoReader(ROOT, fs) };
}
export function currentLexicon(type: string): string {
  return FILES[`${LEX}/${type}.json`] as string;
}
