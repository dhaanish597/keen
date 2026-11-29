// Staleness check for docs/claims.json. Repository facts must match the repository; git facts
// (commit counts) are left out because a shallow CI clone has too little history. Numbers next to
// `<!-- claim: id -->` markers in the docs must match the claim on file.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { docMarkerProblems, staleClaimIds } from "../lib/claims-check.mjs";
import { runCheck, runClaims } from "../claims.mjs";
import { FILES, hook, makeRepo } from "./helpers/repo-fixture.mjs";

const claim = (id, value, extra = {}) => ({
  id,
  value,
  display: String(value),
  n: typeof value === "number" ? value : null,
  source: { file: "f", field: "x" },
  generated: true,
  ...extra,
});

describe("staleClaimIds", () => {
  test("equal generated claims are not stale", () => {
    expect(staleClaimIds([claim("a", 1), claim("b", 2)], [claim("b", 2), claim("a", 1)])).toEqual([]);
  });
  test("a changed value, a missing claim and an extra claim are all stale, sorted", () => {
    const onFile = [claim("a", 1), claim("c", 3)];
    const fresh = [claim("a", 2), claim("b", 2)];
    expect(staleClaimIds(onFile, fresh)).toEqual(["a", "b", "c"]);
  });
  test("git claims are ignored on both sides", () => {
    const onFile = [claim("git.commits.total", 10), claim("a", 1)];
    const fresh = [claim("git.commits.total", 99), claim("a", 1)];
    expect(staleClaimIds(onFile, fresh)).toEqual([]);
  });
  test("manual claims are ignored", () => {
    expect(staleClaimIds([claim("m", 1, { generated: false })], [])).toEqual([]);
  });
});

describe("docMarkerProblems", () => {
  const claims = [claim("a.count", 17), claim("git.commit", "b2e447a")];
  const check = (text) => docMarkerProblems(text, claims, "DOC.md");
  test("a number that matches its claim is fine, in prose, tables, parentheses and backticks", () => {
    const text =
      "17 <!-- claim: a.count --> specs, (17 <!-- claim: a.count -->), | 17 <!-- claim: a.count --> |\nat `b2e447a` <!-- claim: git.commit -->.";
    expect(check(text)).toEqual([]);
  });
  test("a number that differs from its claim is a problem naming the file, line and id", () => {
    const problems = check("ok\n16 <!-- claim: a.count --> specs");
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/DOC\.md:2/);
    expect(problems[0]).toMatch(/a\.count/);
  });
  test("an unknown claim id is a problem", () => {
    expect(check("3 <!-- claim: nope.id -->")[0]).toMatch(/nope\.id/);
  });
  test("a marker with no number before it is a problem", () => {
    expect(check("specs <!-- claim: a.count -->")).toHaveLength(1);
  });
  test("a marker at the start of the text is a problem, not a crash", () => {
    expect(check("<!-- claim: a.count -->")).toHaveLength(1);
  });
  test("text without markers has no problems", () => {
    expect(check("There are 17 specs.")).toEqual([]);
  });
});

describe("runCheck", () => {
  const GIT = { commit: "abc1234", total: 9, byTag: { one: 9 }, untagged: 0 };
  function setup() {
    const root = makeRepo({
      ...FILES,
      "manifest.json": JSON.stringify({ source: { count: 3 }, splits: { train: { count: 1 }, dev: { count: 1 }, heldout: { count: 1 } } }),
      "README.md": "3 <!-- claim: kiro.specs.total --> specs\n",
    });
    const paths = {
      root,
      manifestPath: join(root, "manifest.json"),
      heldoutPath: join(root, "none.json"),
      outPath: join(root, "docs/claims.json"),
      docs: ["README.md"],
    };
    mkdirSync(dirname(paths.outPath), { recursive: true });
    writeFileSync(paths.outPath, JSON.stringify({ claims: [] }));
    expect(runClaims({ ...paths, gitFacts: GIT }).code).toBe(0);
    return paths;
  }
  test("fresh claims and matching docs pass", () => {
    expect(runCheck(setup()).code).toBe(0);
  });
  test("a changed repository makes the claims stale and names the ids", () => {
    const paths = setup();
    writeFileSync(join(paths.root, ".kiro/hooks/c.json"), hook("SessionStart"));
    const result = runCheck(paths);
    expect(result.code).toBe(1);
    expect(result.message).toMatch(/kiro\.hooks\.files/);
    expect(result.message).toMatch(/node scripts\/claims\.mjs/);
  });
  test("new commits do not make the claims stale", () => {
    const paths = setup();
    const later = { commit: "def5678", total: 10, byTag: { one: 10 }, untagged: 0 };
    expect(runClaims({ ...paths, gitFacts: later }).code).toBe(0);
    expect(runCheck(paths).code).toBe(0);
  });
  test("a doc number that no longer matches its claim fails", () => {
    const paths = setup();
    writeFileSync(join(paths.root, "README.md"), "4 <!-- claim: kiro.specs.total --> specs\n");
    const result = runCheck(paths);
    expect(result.code).toBe(1);
    expect(result.message).toMatch(/README\.md:1/);
  });
  test("claims without the git commit claim fail", () => {
    const paths = setup();
    runClaims({ ...paths, gitFacts: null });
    const result = runCheck(paths);
    expect(result.code).toBe(1);
    expect(result.message).toMatch(/git\.commit/);
  });
  test("an unreadable claims file fails with exit 1", () => {
    const paths = setup();
    writeFileSync(paths.outPath, "{ broken");
    expect(runCheck(paths).code).toBe(1);
  });
});

describe("this repository", () => {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  test("docs/claims.json repository facts match the repository, and README.md and KIRO.md match the claims", () => {
    expect(runCheck({ root })).toEqual({ code: 0, message: "claims: up to date" });
  });
  test("README.md and docs/KIRO.md carry claim markers", () => {
    for (const file of ["README.md", "docs/KIRO.md"]) {
      expect(readFileSync(join(root, file), "utf8")).toMatch(/<!-- claim: [\w.-]+ -->/);
    }
  });
});
