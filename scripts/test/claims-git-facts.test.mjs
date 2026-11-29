// Git facts for docs/claims.json: commit total and per-spec tag counts from commit subjects,
// plus the commit the facts were computed at.
import { describe, expect, test } from "vitest";
import { collectGitFacts, parseSubjects } from "../lib/git-facts.mjs";

describe("parseSubjects", () => {
  test("counts a trailing [spec] tag per commit and the total", () => {
    const facts = parseSubjects([
      "feat(engine): T3.2 stage state machine [scam-engine]",
      "fix(web): T1.1 a thing [live-station]",
      "test(engine): T3.3 more [scam-engine]",
    ]);
    expect(facts).toEqual({ total: 3, byTag: { "live-station": 1, "scam-engine": 2 }, untagged: 0 });
  });
  test("a commit with two tags counts once for each, and once in the total", () => {
    const facts = parseSubjects(["docs: specs and setup [setup] [specs]"]);
    expect(facts).toEqual({ total: 1, byTag: { setup: 1, specs: 1 }, untagged: 0 });
  });
  test("a subject with no trailing tag is untagged", () => {
    expect(parseSubjects(["chore: initialize Keen repository"])).toEqual({ total: 1, byTag: {}, untagged: 1 });
  });
  test("a bracket in the middle of a subject is not a tag, and neither is upper case", () => {
    const facts = parseSubjects(["fix(engine): redact [NUM] tokens", "feat: x [NUM]", "docs: y [release]"]);
    expect(facts).toEqual({ total: 3, byTag: { release: 1 }, untagged: 2 });
  });
  test("an empty history has no commits", () => {
    expect(parseSubjects([])).toEqual({ total: 0, byTag: {}, untagged: 0 });
  });
  test("tags come out in sorted order whatever the input order", () => {
    const facts = parseSubjects(["a [zeta]", "b [alpha]"]);
    expect(Object.keys(facts.byTag)).toEqual(["alpha", "zeta"]);
  });
});

describe("collectGitFacts", () => {
  test("reads subjects and the short hash of HEAD through the runner", () => {
    const calls = [];
    const run = (args) => {
      calls.push(args.join(" "));
      return args[0] === "rev-parse" ? "abc1234\n" : "feat: a [one]\nfix: b [one]\n";
    };
    const facts = collectGitFacts("/repo", run);
    expect(facts).toEqual({ commit: "abc1234", total: 2, byTag: { one: 2 }, untagged: 0 });
    expect(calls).toEqual(["rev-parse --short=7 HEAD", "log --format=%s HEAD"]);
  });
  test("an unreadable history is an error that does not echo git output", () => {
    const run = () => {
      throw new Error("fatal: secret path /x");
    };
    expect(() => collectGitFacts("/repo", run)).toThrow(/git history/);
    expect(() => collectGitFacts("/repo", run)).not.toThrow(/secret path/);
  });
  test("a hash that is not 7 to 40 hex characters is an error", () => {
    expect(() => collectGitFacts("/repo", (args) => (args[0] === "rev-parse" ? "not a hash" : ""))).toThrow(/commit/);
  });
});
