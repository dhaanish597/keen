// Turns repository facts and git facts into claims in the existing claims format.
// Pure: no file or git access here. Counts are whole numbers, so display is String(value).

const SPECS = ".kiro/specs/*/.config.kiro";
const REQUIREMENTS = ".kiro/specs/*/requirements.md";
const PBT = ".kiro/steering/pbt-honesty.md";
const HOOKS = ".kiro/hooks/*.json";
const STEERING = ".kiro/steering/*.md";
const AGENTS = ".kiro/agents/*.json";
const MCP = "packages/mcp/src/**/*.ts";
const SCHEMA = "packages/corpus/SCHEMA.md";
const GIT = "git log";

function count(id, value, file, field) {
  return { id, value, display: String(value), n: value, source: { file, field }, generated: true };
}

function mapped(prefix, map, file, field) {
  return Object.entries(map).map(([key, value]) => count(`${prefix}.${key}`, value, file, `${field}: ${key}`));
}

function specClaims({ specs, requirements }) {
  return [
    count("kiro.specs.total", specs.total, SPECS, "specType"),
    count("kiro.specs.feature", specs.feature, SPECS, "specType: feature"),
    count("kiro.specs.requirements_first", specs.requirementsFirst, SPECS, "workflowType: requirements-first"),
    count("kiro.specs.design_first", specs.designFirst, SPECS, "workflowType: design-first"),
    count("kiro.specs.bugfix", specs.bugfix, SPECS, "specType: bugfix"),
    count("kiro.requirements.total", requirements.total, REQUIREMENTS, "### Requirement headings"),
    count("kiro.acceptance_criteria.total", requirements.acceptanceCriteria, REQUIREMENTS, "numbered items under Acceptance Criteria"),
  ];
}

function setupClaims({ properties, hooks, steering, agents }) {
  return [
    count("kiro.properties.total", properties.total, PBT, "catalogue rows P<nn>"),
    count("kiro.hooks.files", hooks.files, HOOKS, "files"),
    count("kiro.hooks.entries", hooks.entries, HOOKS, "hooks list entries"),
    ...mapped("kiro.hooks.trigger", hooks.byTrigger, HOOKS, "trigger"),
    count("kiro.steering.total", steering.total, STEERING, "files"),
    ...mapped("kiro.steering.inclusion", steering.byInclusion, STEERING, "front matter inclusion"),
    count("kiro.agents.total", agents.total, AGENTS, "files"),
    ...mapped("kiro.agents.model", agents.byModel, AGENTS, "model"),
  ];
}

/** Claims for the counts in `collectRepoFacts`. Order is fixed so the output file is stable. */
export function repoClaims(facts) {
  return [
    ...specClaims(facts),
    ...setupClaims(facts),
    count("keen_mcp.tools", facts.mcp.tools, MCP, "registerTool calls"),
    count("corpus.families", facts.corpus.families, SCHEMA, "Families list"),
  ];
}

/** Claims for the counts in `collectGitFacts`. They describe history up to the named commit. */
export function gitClaims(facts) {
  return [
    { id: "git.commit", value: facts.commit, display: facts.commit, n: null, source: { file: GIT, field: "HEAD" }, generated: true },
    count("git.commits.total", facts.total, GIT, "commit subjects"),
    ...mapped("git.commits.spec", facts.byTag, GIT, "trailing [tag] in subject"),
    count("git.commits.untagged", facts.untagged, GIT, "subjects without a trailing [tag]"),
  ];
}
