// File lists for repo checks: everything git would consider committing
// (tracked plus untracked files that are not ignored).
import { execFileSync } from "node:child_process";

function gitLines(args) {
  const out = execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return out.split("\n").filter((line) => line.length > 0);
}

export function committableFiles() {
  return gitLines(["ls-files", "--cached", "--others", "--exclude-standard"]);
}

/** Files changed against HEAD plus new untracked files. Works before the first commit. */
export function changedFiles() {
  const untracked = gitLines(["ls-files", "--others", "--exclude-standard"]);
  let modified = [];
  try {
    modified = gitLines(["diff", "--name-only", "HEAD"]);
  } catch {
    modified = gitLines(["ls-files", "--cached"]);
  }
  return [...new Set([...modified, ...untracked])];
}
