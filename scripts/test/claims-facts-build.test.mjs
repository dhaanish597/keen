// Repository and git facts become claims in the existing claims format: id, value, display, n,
// source, generated. Source files name where the number was computed from.
import { describe, expect, test } from "vitest";
import { buildClaims } from "../lib/claims-build.mjs";
import { gitClaims, repoClaims } from "../lib/claims-facts.mjs";

const REPO = {
  specs: { total: 17, feature: 11, requirementsFirst: 9, designFirst: 2, bugfix: 6 },
  requirements: { total: 124, acceptanceCriteria: 659 },
  properties: { total: 60 },
  hooks: { files: 9, entries: 12, byTrigger: { PostFileSave: 3, PreToolUse: 6 } },
  steering: { total: 10, byInclusion: { always: 4, fileMatch: 4 } },
  agents: { total: 8, byModel: { "claude-haiku-5.5": 3, "claude-opus-5.5": 5 } },
  mcp: { tools: 7 },
  corpus: { families: 8 },
};
const GIT = { commit: "b2e447a", total: 330, byTag: { "scam-engine": 48, setup: 5 }, untagged: 1 };
const byId = (claims, id) => claims.find((c) => c.id === id);

describe("repoClaims", () => {
  const claims = repoClaims(REPO);
  test("spec counts by type", () => {
    expect(byId(claims, "kiro.specs.total")).toEqual({
      id: "kiro.specs.total",
      value: 17,
      display: "17",
      n: 17,
      source: { file: ".kiro/specs/*/.config.kiro", field: "specType" },
      generated: true,
    });
    expect(byId(claims, "kiro.specs.feature").value).toBe(11);
    expect(byId(claims, "kiro.specs.requirements_first").value).toBe(9);
    expect(byId(claims, "kiro.specs.design_first").value).toBe(2);
    expect(byId(claims, "kiro.specs.bugfix").value).toBe(6);
  });
  test("requirements, acceptance criteria and properties", () => {
    expect(byId(claims, "kiro.requirements.total").value).toBe(124);
    expect(byId(claims, "kiro.acceptance_criteria.total").value).toBe(659);
    expect(byId(claims, "kiro.properties.total")).toMatchObject({ value: 60, source: { file: ".kiro/steering/pbt-honesty.md" } });
  });
  test("hooks by file, entry and trigger", () => {
    expect(byId(claims, "kiro.hooks.files").value).toBe(9);
    expect(byId(claims, "kiro.hooks.entries").value).toBe(12);
    expect(byId(claims, "kiro.hooks.trigger.PreToolUse").value).toBe(6);
    expect(byId(claims, "kiro.hooks.trigger.PostFileSave").value).toBe(3);
  });
  test("steering by inclusion mode, agents by model, tools and families", () => {
    expect(byId(claims, "kiro.steering.total").value).toBe(10);
    expect(byId(claims, "kiro.steering.inclusion.always").value).toBe(4);
    expect(byId(claims, "kiro.agents.total").value).toBe(8);
    expect(byId(claims, "kiro.agents.model.claude-opus-5.5").value).toBe(5);
    expect(byId(claims, "keen_mcp.tools").value).toBe(7);
    expect(byId(claims, "corpus.families").value).toBe(8);
  });
  test("every claim is generated, has a numeric n equal to its value and a file source", () => {
    for (const c of claims) {
      expect(c.generated).toBe(true);
      expect(c.n).toBe(c.value);
      expect(c.display).toBe(String(c.value));
      expect(typeof c.source.file).toBe("string");
      expect(typeof c.source.field).toBe("string");
    }
  });
  test("ids are unique and the order is stable", () => {
    const ids = claims.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(repoClaims(REPO).map((c) => c.id)).toEqual(ids);
  });
});

describe("gitClaims", () => {
  const claims = gitClaims(GIT);
  test("the commit hash the facts were computed at is a string claim", () => {
    expect(byId(claims, "git.commit")).toEqual({
      id: "git.commit",
      value: "b2e447a",
      display: "b2e447a",
      n: null,
      source: { file: "git log", field: "HEAD" },
      generated: true,
    });
  });
  test("commit total, per-tag counts and untagged", () => {
    expect(byId(claims, "git.commits.total")).toMatchObject({ value: 330, display: "330", n: 330 });
    expect(byId(claims, "git.commits.spec.scam-engine").value).toBe(48);
    expect(byId(claims, "git.commits.spec.setup").value).toBe(5);
    expect(byId(claims, "git.commits.untagged").value).toBe(1);
  });
});

describe("buildClaims with facts", () => {
  const manifest = { source: { count: 120 }, splits: { train: { count: 58 }, dev: { count: 31 }, heldout: { count: 31 } } };
  test("the four corpus claims keep their ids, values and order", () => {
    const result = buildClaims({ heldout: null, manifest, existing: [], repoFacts: REPO, gitFacts: GIT });
    expect(result.claims.slice(0, 4).map((c) => [c.id, c.value])).toEqual([
      ["corpus.total", 120],
      ["corpus.train", 58],
      ["corpus.dev", 31],
      ["corpus.heldout", 31],
    ]);
  });
  test("facts are optional: without them the output is the old output", () => {
    const old = buildClaims({ heldout: null, manifest, existing: [] });
    const nulls = buildClaims({ heldout: null, manifest, existing: [], repoFacts: null, gitFacts: null });
    expect(JSON.stringify(nulls)).toBe(JSON.stringify(old));
  });
  test("is idempotent with facts, and drops git claims when git facts are gone", () => {
    const first = buildClaims({ heldout: null, manifest, existing: [], repoFacts: REPO, gitFacts: GIT });
    const again = buildClaims({ heldout: null, manifest, existing: first.claims, repoFacts: REPO, gitFacts: GIT });
    expect(JSON.stringify(again)).toBe(JSON.stringify(first));
    const noGit = buildClaims({ heldout: null, manifest, existing: first.claims, repoFacts: REPO, gitFacts: null });
    expect(noGit.claims.some((c) => c.id.startsWith("git."))).toBe(false);
  });
  test("a manual claim that reuses a fact id is an error naming the id", () => {
    const clash = { id: "kiro.specs.total", value: 1, display: "1", n: 1, source: { file: "a", field: "b" }, generated: false };
    expect(() => buildClaims({ heldout: null, manifest, existing: [clash], repoFacts: REPO, gitFacts: null })).toThrow(/kiro\.specs\.total/);
  });
});
