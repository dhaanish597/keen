// Repository facts for docs/claims.json: every count is computed from files, never typed.
// The fixture tree (helpers/repo-fixture.mjs) mirrors the real layout at a small size.
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { collectRepoFacts } from "../lib/repo-facts.mjs";
import { FILES, config, makeRepo } from "./helpers/repo-fixture.mjs";

describe("collectRepoFacts", () => {
  const facts = collectRepoFacts(makeRepo(FILES));

  test("counts specs by type from .config.kiro", () => {
    expect(facts.specs).toEqual({ total: 3, feature: 2, requirementsFirst: 1, designFirst: 1, bugfix: 1 });
  });
  test("counts requirement headings and numbered acceptance criteria in feature specs only", () => {
    expect(facts.requirements).toEqual({ total: 4, acceptanceCriteria: 6 });
  });
  test("counts property rows P<nn> in pbt-honesty.md", () => {
    expect(facts.properties).toEqual({ total: 3 });
  });
  test("counts hook files, hook entries and entries by trigger", () => {
    expect(facts.hooks).toEqual({ files: 2, entries: 3, byTrigger: { PreToolUse: 2, SessionStart: 1 } });
  });
  test("counts steering files by inclusion mode from the front matter", () => {
    expect(facts.steering).toEqual({ total: 4, byInclusion: { always: 2, auto: 1, fileMatch: 1 } });
  });
  test("counts project agents by model and ignores the prompts folder", () => {
    expect(facts.agents).toEqual({ total: 3, byModel: { "claude-haiku-5.5": 1, "claude-sonnet-5.5": 2 } });
  });
  test("counts registerTool calls in packages/mcp/src only, in .ts files", () => {
    expect(facts.mcp).toEqual({ tools: 3 });
  });
  test("counts the scam families listed in SCHEMA.md under Families", () => {
    expect(facts.corpus).toEqual({ families: 3 });
  });
  test("is deterministic", () => {
    const root = makeRepo(FILES);
    expect(JSON.stringify(collectRepoFacts(root))).toBe(JSON.stringify(collectRepoFacts(root)));
  });
});

describe("collectRepoFacts refuses unreadable sources", () => {
  const without = (path) => Object.fromEntries(Object.entries(FILES).filter(([key]) => key !== path));
  test("a malformed .config.kiro names the file", () => {
    const root = makeRepo({ ...FILES, ".kiro/specs/alpha/.config.kiro": "{ broken" });
    expect(() => collectRepoFacts(root)).toThrow(/alpha\/\.config\.kiro/);
  });
  test("an unknown spec type is an error", () => {
    const root = makeRepo({ ...FILES, ".kiro/specs/alpha/.config.kiro": config("x", "other") });
    expect(() => collectRepoFacts(root)).toThrow(/spec type/);
  });
  test("a steering file without an inclusion mode is an error", () => {
    const root = makeRepo({ ...FILES, ".kiro/steering/tech.md": "# no front matter\n" });
    expect(() => collectRepoFacts(root)).toThrow(/tech\.md/);
  });
  test("an agent without a model is an error", () => {
    const root = makeRepo({ ...FILES, ".kiro/agents/one.json": "{}" });
    expect(() => collectRepoFacts(root)).toThrow(/one\.json/);
  });
  test("a missing SCHEMA.md or families list is an error", () => {
    expect(() => collectRepoFacts(makeRepo(without("packages/corpus/SCHEMA.md")))).toThrow(/SCHEMA\.md/);
    const root = makeRepo({ ...FILES, "packages/corpus/SCHEMA.md": "## Fields\n" });
    expect(() => collectRepoFacts(root)).toThrow(/Families/);
  });
  test("a missing folder is an error naming the folder", () => {
    expect(() => collectRepoFacts(makeRepo({ "README.md": "x" }))).toThrow(/\.kiro\/specs/);
  });
});

describe("collectRepoFacts on this repository", () => {
  test("the numbers are plausible and the eight families are found", () => {
    const facts = collectRepoFacts(fileURLToPath(new URL("../..", import.meta.url)));
    expect(facts.corpus.families).toBe(8);
    expect(facts.specs.total).toBe(facts.specs.feature + facts.specs.bugfix);
    expect(facts.requirements.total).toBeGreaterThan(0);
    expect(facts.mcp.tools).toBeGreaterThan(0);
  });
});
