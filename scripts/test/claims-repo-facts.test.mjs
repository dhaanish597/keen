// Repository facts for docs/claims.json: every count is computed from files, never typed.
// The fixture tree below mirrors the real layout at a small size.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { collectRepoFacts } from "../lib/repo-facts.mjs";

function makeRepo(files) {
  const root = mkdtempSync(join(tmpdir(), "keen-facts-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const config = (workflowType, specType) => JSON.stringify({ specId: "x", workflowType, specType });
const REQUIREMENTS = [
  "# Requirements",
  "### Requirement 1: One",
  "#### Acceptance Criteria",
  "1. THE system SHALL a,",
  "   AND continue on a second line.",
  "2. THE system SHALL b.",
  "### Requirement 2: Two",
  "#### Acceptance Criteria",
  "1. THE system SHALL c.",
  "",
].join("\n");
const hook = (...triggers) => JSON.stringify({ version: "v1", hooks: triggers.map((trigger) => ({ name: trigger, trigger })) });
const agent = (model) => JSON.stringify({ name: "a", model });
const registered = 'server.registerTool(\n  "one",\n  {},\n);\nserver.registerTool(\n  "two",\n  {},\n);\n';

const FILES = {
  ".kiro/specs/alpha/.config.kiro": config("requirements-first", "feature"),
  ".kiro/specs/alpha/requirements.md": REQUIREMENTS,
  ".kiro/specs/beta/.config.kiro": config("design-first", "feature"),
  ".kiro/specs/beta/requirements.md": REQUIREMENTS,
  ".kiro/specs/bugfix-one/.config.kiro": config("bugfix", "bugfix"),
  ".kiro/specs/bugfix-one/bugfix.md": "# Bugfix\n1. Not an acceptance criterion\n",
  ".kiro/steering/pbt-honesty.md": "---\ninclusion: auto\n---\n| P01 | a |\n| P02 | b |\n| P10 | c |\nnot | P99 | row\n",
  ".kiro/steering/product.md": "---\ninclusion: always\n---\n# Product\n",
  ".kiro/steering/tech.md": "---\ninclusion: always\n---\n# Tech\n",
  ".kiro/steering/worker.md": '---\ninclusion: fileMatch\nfileMatchPattern: ["x"]\n---\n',
  ".kiro/hooks/a.json": hook("PreToolUse", "PreToolUse"),
  ".kiro/hooks/b.json": hook("SessionStart"),
  ".kiro/agents/one.json": agent("claude-sonnet-5.5"),
  ".kiro/agents/two.json": agent("claude-sonnet-5.5"),
  ".kiro/agents/three.json": agent("claude-haiku-5.5"),
  ".kiro/agents/prompts/one.md": "prompt text, not an agent",
  "packages/mcp/src/server.ts": registered,
  "packages/mcp/src/tools/x.ts": 'server.registerTool(\n  "three",\n  {},\n);\n',
  "packages/mcp/src/tools/notes.md": "registerTool( is not code here",
  "packages/mcp/test/server.test.ts": "server.registerTool(\n",
  "packages/corpus/SCHEMA.md": "## Fields\n`id`, `family`\n## Families\n`one`, `two`,\n`three`.\n## Rules\n`not_a_family`\n",
};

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
