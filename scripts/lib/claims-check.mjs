// Staleness checks for docs/claims.json. Pure: they compare data and text, and read no files.
//
// Git facts (ids starting `git.`) are left out of the staleness comparison. A shallow clone in CI
// has too little history for commit counts, and the counts change with every commit, including the
// one that records them. Everything else is counted from tracked files and is stable in a clone.

const GIT_PREFIX = "git.";
const MARKER = /(\S*)\s*<!-- claim: ([A-Za-z0-9_.-]+) -->/g;
const LEADING = /^[(*`_|[]+/;
const TRAILING = /[)*`_,.;:\]|]+$/;

function comparable(claims) {
  return new Map(
    claims.filter((c) => c?.generated === true && !String(c.id).startsWith(GIT_PREFIX)).map((c) => [c.id, JSON.stringify(c)]),
  );
}

/** Ids of generated, non-git claims that differ between the file and a fresh build. Sorted. */
export function staleClaimIds(onFile, fresh) {
  const have = comparable(onFile);
  const want = comparable(fresh);
  const ids = new Set([...have.keys(), ...want.keys()]);
  return [...ids].filter((id) => have.get(id) !== want.get(id)).sort();
}

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

/** Problems with `<!-- claim: id -->` markers: the number before a marker must equal the claim's display. */
export function docMarkerProblems(text, claims, label) {
  const byId = new Map(claims.map((c) => [c.id, c]));
  const problems = [];
  for (const match of text.matchAll(MARKER)) {
    const [, token, id] = match;
    const where = `${label}:${lineOf(text, match.index)}`;
    const claim = byId.get(id);
    const shown = token.replace(LEADING, "").replace(TRAILING, "");
    if (claim === undefined) problems.push(`${where} names the unknown claim ${id}`);
    else if (shown.length === 0) problems.push(`${where} has no number before the marker for ${id}`);
    else if (shown !== String(claim.display)) problems.push(`${where} shows ${shown}, but ${id} is ${claim.display}`);
  }
  return problems;
}
