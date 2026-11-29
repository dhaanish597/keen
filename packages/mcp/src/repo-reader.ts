// The only file access in keen-mcp. Read-only and limited to an allowlist:
//   packages/engine/lexicon/*.json, packages/corpus/data/{train,dev}/*.jsonl and
//   packages/corpus/data/split-manifest.json.
// `data/heldout/` and `data/all/` (which holds every script, heldout included) are never read,
// listed or stat'ed. Each path is built from fixed segments under the root, then its real path
// (symlinks resolved) must equal the expected location, or the reader answers null without
// opening anything.
import { dirname, join, resolve } from "node:path";
import { SIGNAL_TYPES } from "@keen/engine";
export type FsLike = Readonly<{
  readFileSync(path: string, enc: "utf8"): string;
  readdirSync(path: string): readonly string[];
  existsSync(path: string): boolean;
  realpathSync(path: string): string;
}>;
export type EvalSplit = "train" | "dev";
export const EVAL_SPLITS: readonly EvalSplit[] = ["train", "dev"];
export interface SplitLine {
  readonly file: string;
  readonly line: number;
  readonly raw: string;
}
export interface RepoReader {
  lexiconFile(type: string): string | null;
  lexiconFiles(): readonly Readonly<{ name: string; text: string }>[] | null;
  splitLines(split: string): readonly SplitLine[] | null;
  manifest(): string | null;
}
const LEXICON_DIR = ["packages", "engine", "lexicon"] as const;
const DATA_DIR = ["packages", "corpus", "data"] as const;
const MANIFEST_NAME = "split-manifest.json";
const WORKSPACE_FILE = "pnpm-workspace.yaml";
function isSplit(value: string): value is EvalSplit {
  return (EVAL_SPLITS as readonly string[]).includes(value);
}
function isSignalType(value: string): boolean {
  return (SIGNAL_TYPES as readonly string[]).includes(value);
}
function attempt<T>(run: () => T): T | null {
  try {
    return run();
  } catch {
    return null;
  }
}
// Walks up from `startDir` to a Keen checkout. Returns its real path, or null.
export function findRepoRoot(startDir: string, fs: FsLike): string | null {
  let dir = resolve(startDir);
  for (;;) {
    const isRoot = fs.existsSync(join(dir, WORKSPACE_FILE)) && fs.existsSync(join(dir, ...LEXICON_DIR));
    if (isRoot) return attempt(() => fs.realpathSync(dir));
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}
class Reader implements RepoReader {
  private readonly root: string | null;
  private readonly fs: FsLike;
  constructor(root: string | null, fs: FsLike) {
    this.root = root === null ? null : attempt(() => fs.realpathSync(root));
    this.fs = fs;
  }
  // The path under the root when its real path is exactly the expected location.
  private checked(segments: readonly string[]): string | null {
    if (this.root === null) return null;
    const path = join(this.root, ...segments);
    const real = attempt(() => this.fs.realpathSync(path));
    return real === path ? path : null;
  }
  private read(segments: readonly string[]): string | null {
    const path = this.checked(segments);
    return path === null ? null : attempt(() => this.fs.readFileSync(path, "utf8"));
  }
  private names(segments: readonly string[], suffix: string): readonly string[] | null {
    const dir = this.checked(segments);
    const all = dir === null ? null : attempt(() => this.fs.readdirSync(dir));
    return all === null ? null : all.filter((n) => n.endsWith(suffix)).sort();
  }
  lexiconFile(type: string): string | null {
    return isSignalType(type) ? this.read([...LEXICON_DIR, `${type}.json`]) : null;
  }
  lexiconFiles(): readonly Readonly<{ name: string; text: string }>[] | null {
    const names = this.names(LEXICON_DIR, ".json");
    if (names === null) return null;
    const files = names.map((name) => ({ name, text: this.read([...LEXICON_DIR, name]) }));
    return files.every((f) => f.text !== null) ? files.map((f) => ({ name: f.name, text: f.text as string })) : null;
  }
  splitLines(split: string): readonly SplitLine[] | null {
    if (!isSplit(split)) return null;
    const names = this.names([...DATA_DIR, split], ".jsonl");
    if (names === null) return null;
    const lines: SplitLine[] = [];
    for (const name of names) {
      const text = this.read([...DATA_DIR, split, name]);
      if (text === null) return null;
      const rows = text.split("\n");
      if (rows.at(-1) === "") rows.pop();
      rows.forEach((raw, i) => lines.push({ file: `${split}/${name}`, line: i + 1, raw }));
    }
    return lines;
  }
  manifest(): string | null {
    return this.read([...DATA_DIR, MANIFEST_NAME]);
  }
}
export function createRepoReader(root: string | null, fs: FsLike): RepoReader {
  return new Reader(root, fs);
}
// The reader used when there is no checkout (the server run elsewhere). Every answer is null.
export const NO_CHECKOUT: RepoReader = {
  lexiconFile: () => null,
  lexiconFiles: () => null,
  splitLines: () => null,
  manifest: () => null,
};
