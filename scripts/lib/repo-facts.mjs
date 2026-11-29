// Repository facts for docs/claims.json. Every number is counted from files under `root`, never
// typed. A source that cannot be read is an error that names the file, not a zero.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SPEC_TYPES = ["feature", "bugfix"];
const WORKFLOWS = ["requirements-first", "design-first", "bugfix"];

function fail(message) {
  throw new Error(`claims: ${message}`);
}

function readText(root, path) {
  const full = join(root, path);
  if (!existsSync(full)) fail(`${path} is missing`);
  return readFileSync(full, "utf8");
}

function readJson(root, path) {
  try {
    return JSON.parse(readText(root, path));
  } catch (error) {
    if (String(error.message).startsWith("claims:")) throw error;
    return fail(`${path} is not valid JSON`);
  }
}

function listDir(root, dir) {
  if (!existsSync(join(root, dir))) fail(`${dir} is missing`);
  return readdirSync(join(root, dir), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
}

function bump(map, key) {
  return { ...map, [key]: (map[key] ?? 0) + 1 };
}

function sortedKeys(map) {
  return Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)));
}

function specConfigs(root) {
  return listDir(root, ".kiro/specs")
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const config = readJson(root, `.kiro/specs/${entry.name}/.config.kiro`);
      if (!SPEC_TYPES.includes(config.specType)) fail(`${entry.name} has an unknown spec type`);
      if (!WORKFLOWS.includes(config.workflowType)) fail(`${entry.name} has an unknown workflow type`);
      return { name: entry.name, ...config };
    });
}

function countAcceptanceCriteria(markdown) {
  let inside = false;
  let count = 0;
  for (const line of markdown.split("\n")) {
    if (line.startsWith("#")) inside = /^####\s+Acceptance Criteria/.test(line);
    else if (inside && /^\d+\.\s/.test(line)) count += 1;
  }
  return count;
}

function specFacts(configs) {
  const feature = configs.filter((c) => c.specType === "feature");
  const workflow = (type) => feature.filter((c) => c.workflowType === type).length;
  return {
    total: configs.length,
    feature: feature.length,
    requirementsFirst: workflow("requirements-first"),
    designFirst: workflow("design-first"),
    bugfix: configs.filter((c) => c.specType === "bugfix").length,
  };
}

function requirementFacts(root, configs) {
  const texts = configs
    .filter((c) => c.specType === "feature")
    .map((c) => readText(root, `.kiro/specs/${c.name}/requirements.md`));
  return {
    total: texts.reduce((sum, t) => sum + (t.match(/^### Requirement /gm) ?? []).length, 0),
    acceptanceCriteria: texts.reduce((sum, t) => sum + countAcceptanceCriteria(t), 0),
  };
}

function propertyFacts(root) {
  const text = readText(root, ".kiro/steering/pbt-honesty.md");
  return { total: (text.match(/^\| P\d+ \|/gm) ?? []).length };
}

function hookFacts(root) {
  const files = listDir(root, ".kiro/hooks").filter((e) => e.isFile() && e.name.endsWith(".json"));
  let byTrigger = {};
  let entries = 0;
  for (const file of files) {
    const doc = readJson(root, `.kiro/hooks/${file.name}`);
    if (!Array.isArray(doc.hooks)) fail(`.kiro/hooks/${file.name} has no hooks list`);
    for (const hook of doc.hooks) {
      if (typeof hook.trigger !== "string") fail(`.kiro/hooks/${file.name} has a hook without a trigger`);
      byTrigger = bump(byTrigger, hook.trigger);
      entries += 1;
    }
  }
  return { files: files.length, entries, byTrigger: sortedKeys(byTrigger) };
}

function steeringFacts(root) {
  const files = listDir(root, ".kiro/steering").filter((e) => e.isFile() && e.name.endsWith(".md"));
  let byInclusion = {};
  for (const file of files) {
    const text = readText(root, `.kiro/steering/${file.name}`);
    const mode = /^---\n(?:[^\n]*\n)*?inclusion:\s*(\w+)\s*\n(?:[^\n]*\n)*?---/.exec(text)?.[1];
    if (mode === undefined) fail(`.kiro/steering/${file.name} has no inclusion mode in its front matter`);
    byInclusion = bump(byInclusion, mode);
  }
  return { total: files.length, byInclusion: sortedKeys(byInclusion) };
}

function agentFacts(root) {
  const files = listDir(root, ".kiro/agents").filter((e) => e.isFile() && e.name.endsWith(".json"));
  let byModel = {};
  for (const file of files) {
    const model = readJson(root, `.kiro/agents/${file.name}`).model;
    if (typeof model !== "string" || model.length === 0) fail(`.kiro/agents/${file.name} has no model`);
    byModel = bump(byModel, model);
  }
  return { total: files.length, byModel: sortedKeys(byModel) };
}

function mcpFacts(root) {
  const dir = "packages/mcp/src";
  if (!existsSync(join(root, dir))) fail(`${dir} is missing`);
  const files = readdirSync(join(root, dir), { recursive: true }).filter((name) => String(name).endsWith(".ts"));
  const tools = files.reduce((sum, name) => {
    const text = readFileSync(join(root, dir, String(name)), "utf8");
    return sum + (text.match(/\.registerTool\(/g) ?? []).length;
  }, 0);
  return { tools };
}

function corpusFacts(root) {
  const schema = readText(root, "packages/corpus/SCHEMA.md");
  const section = /^## Families\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(schema);
  if (section === null) fail("packages/corpus/SCHEMA.md has no Families section");
  return { families: (section[1].match(/`[a-z_]+`/g) ?? []).length };
}

/** Counts every repository fact from files under `root`. Returns plain data, sorted and stable. */
export function collectRepoFacts(root) {
  const configs = specConfigs(root);
  return {
    specs: specFacts(configs),
    requirements: requirementFacts(root, configs),
    properties: propertyFacts(root),
    hooks: hookFacts(root),
    steering: steeringFacts(root),
    agents: agentFacts(root),
    mcp: mcpFacts(root),
    corpus: corpusFacts(root),
  };
}
