// The real dependencies of the stdio server: the node file system behind the RepoReader,
// rooted at the Keen checkout that holds this file (or none, when run elsewhere).
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRepoReader, findRepoRoot, type FsLike } from "./repo-reader.ts";
import type { ServerDeps } from "./server.ts";
export const NODE_FS: FsLike = {
  readFileSync: (path, enc) => readFileSync(path, enc),
  readdirSync: (path) => readdirSync(path),
  existsSync: (path) => existsSync(path),
  realpathSync: (path) => realpathSync(path),
};
export function realDeps(startDir: string = dirname(fileURLToPath(import.meta.url))): ServerDeps {
  return { repo: createRepoReader(findRepoRoot(startDir, NODE_FS), NODE_FS) };
}
