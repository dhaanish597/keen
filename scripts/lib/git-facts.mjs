// Git facts for docs/claims.json: the commit total and a count per [spec] tag, read from commit
// subjects, plus the commit the facts were computed at. A shallow clone has too little history,
// so these facts are never part of the staleness check (see claims-check.mjs).
import { execFileSync } from "node:child_process";

const TRAILING_TAGS = /((?:\s*\[[a-z][a-z0-9-]*\])+)\s*$/;
const ONE_TAG = /\[([a-z][a-z0-9-]*)\]/g;
const HASH = /^[0-9a-f]{7,40}$/;

/** Counts commits and trailing `[tag]` groups in subject lines. */
export function parseSubjects(subjects) {
  const counts = new Map();
  let untagged = 0;
  for (const subject of subjects) {
    const tail = TRAILING_TAGS.exec(subject)?.[1];
    if (tail === undefined) {
      untagged += 1;
      continue;
    }
    for (const [, tag] of tail.matchAll(ONE_TAG)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  const byTag = Object.fromEntries([...counts].sort(([a], [b]) => a.localeCompare(b)));
  return { total: subjects.length, byTag, untagged };
}

function gitRunner(root) {
  return (args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

/** Reads the history through `run(args)`, which returns git's stdout. Errors never echo git output. */
export function collectGitFacts(root, run = gitRunner(root)) {
  let hash;
  let subjects;
  try {
    hash = run(["rev-parse", "--short=7", "HEAD"]).trim();
    subjects = run(["log", "--format=%s", "HEAD"]).split("\n").filter((line) => line.length > 0);
  } catch {
    throw new Error("claims: the git history is unreadable");
  }
  if (!HASH.test(hash)) throw new Error("claims: the git commit hash is not valid");
  return { commit: hash, ...parseSubjects(subjects) };
}
