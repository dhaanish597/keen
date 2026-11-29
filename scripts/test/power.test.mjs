// R9.1 to R9.3: the Kiro Power `keen-scam-engine` has a valid manifest, starts keen-mcp with no
// keys, and ships the add-scam-family skill.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
const POWER = join(import.meta.dirname, "..", "..", "powers", "keen");
const read = (name) => readFileSync(join(POWER, name), "utf8");
const manifest = () => JSON.parse(read("plugin.json"));
const mcp = () => JSON.parse(read("mcp.json"));
describe("R9.1 plugin.json", () => {
  test("carries the schema URL and the required fields", () => {
    const m = manifest();
    expect(m.$schema).toBe("https://agent-plugins.org/schemas/1.0.0/plugin.schema.json");
    expect(m.name).toBe("keen-scam-engine");
    expect(m.name).toMatch(/^(?!.*(?:--|\.\.))[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/);
    expect(m.name.length).toBeLessThanOrEqual(64);
    for (const key of ["version", "description", "license", "repository"]) expect(typeof m[key]).toBe("string");
    expect(m.license).toBe("MIT");
    expect(m.author).toEqual({ name: "Dhaanish" });
    expect(m.repository).toBe("https://github.com/dhaanish597/keen");
  });
  test("has only keys the schema allows, and the required keywords", () => {
    const allowed = new Set(["$schema", "name", "version", "description", "author", "homepage", "repository", "license", "keywords", "extensions"]);
    for (const key of Object.keys(manifest())) expect(allowed.has(key), key).toBe(true);
    expect(manifest().keywords).toEqual(expect.arrayContaining(["keen", "scam call", "scam script", "fraud call detection", "digital arrest", "redaction", "india"]));
  });
  test("the version is a semantic version and the description names the job", () => {
    expect(manifest().version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest().description.length).toBeGreaterThan(40);
  });
});
describe("R9.2 mcp.json", () => {
  test("starts keen-mcp from the checkout with no env and no key-like values", () => {
    const servers = mcp().mcpServers;
    expect(Object.keys(servers)).toEqual(["keen"]);
    expect(servers.keen).toEqual({ command: "node", args: ["packages/mcp/src/index.ts"] });
    expect(servers.keen.env).toBeUndefined();
    expect(JSON.stringify(mcp())).not.toMatch(/key|token|secret|password|sk-|Bearer/i);
  });
});
describe("R9.3 add-scam-family skill", () => {
  const skill = () => read("skills/add-scam-family/SKILL.md");
  test("has front matter with a name that matches its folder and a description", () => {
    const head = /^---\n([\s\S]*?)\n---\n/.exec(skill())?.[1] ?? "";
    expect(head).toMatch(/^name: add-scam-family$/m);
    expect(head).toMatch(/^description: .{40,}$/m);
  });
  test.each([
    ["the families folder", /packages\/corpus\/families/],
    ["the cap of 8 on main (D7)", /D7/],
    ["the frozen split", /frozen/i],
    ["review of candidates", /review/i],
    ["promotion through propose_lexicon_phrase diffs", /propose_lexicon_phrase/],
    ["a DECISIONS entry", /DECISIONS/],
    ["the demo branch that is never merged", /demo\/summon-ghost/],
    ["validate-candidates", /validate-candidates/],
  ])("covers %s", (_name, pattern) => {
    expect(skill()).toMatch(pattern);
  });
  test("tells nobody to edit the held-out split or data/all", () => {
    expect(skill()).toMatch(/never (read|touch|edit)/i);
  });
});
