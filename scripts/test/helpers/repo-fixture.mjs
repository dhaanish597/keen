// A small repository tree in a temp folder, with the layout that collectRepoFacts reads.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export function makeRepo(files) {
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

export const FILES = {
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
export { config, hook };
