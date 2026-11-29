// R10.1 to R10.4: the summon-a-ghost hook fires only for a new family description and its
// prompt keeps every guard (write scope, train-only reads, the cap of 8, no hollow assertions).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
const FILE = join(import.meta.dirname, "..", "..", ".kiro", "hooks", "summon-ghost.json");
const config = () => JSON.parse(readFileSync(FILE, "utf8"));
const hook = () => config().hooks[0];
describe("R10.1 the trigger", () => {
  test("is one v1 hook with an agent action on file create", () => {
    expect(config().version).toBe("v1");
    expect(config().hooks).toHaveLength(1);
    expect(hook().trigger).toBe("PostFileCreate");
    expect(hook().action.type).toBe("agent");
    expect(typeof hook().action.prompt).toBe("string");
    expect(hook().timeout).toBeGreaterThan(0);
  });
  test.each([
    ["packages/corpus/families/sim_upgrade.md", true],
    ["packages/corpus/families/tech_support.md", true],
    ["packages/corpus/families/README.md", false],
    ["packages/corpus/families/Sim.md", false],
    ["packages/corpus/families/sub/sim_upgrade.md", false],
    ["packages/corpus/data/train/x.jsonl", false],
    ["packages/corpus/candidates/families/sim_upgrade/README.md", false],
  ])("matcher on %s is %s", (path, expected) => {
    expect(new RegExp(hook().matcher).test(path)).toBe(expected);
  });
});
describe("R10.2 to R10.4 the prompt", () => {
  const prompt = () => hook().action.prompt;
  test.each([
    ["starts with the branch check", /Step 0[^]*git branch --show-current/],
    ["names the cap of 8 and D7", /more than 8[^]*D7/],
    ["writes only a README at the cap", /write ONLY packages\/corpus\/candidates\/families\/<family>\/README\.md/],
    ["names the five outputs", /lexicon-stubs\.json[^]*locale-keys\.json[^]*prop\.draft\.ts[^]*replay-fixture\.jsonl[^]*README\.md/],
    ["checks every phrase with propose_lexicon_phrase", /Check EACH phrase with propose_lexicon_phrase/],
    ["marks hi and ta pending", /pending/],
    ["uses test.todo and forbids hollow assertions", /test\.todo[^]*hollow assertion/],
    ["limits writes to the candidates folder", /Never write outside packages\/corpus\/candidates\/families\/<family>\//],
    ["bars data, live lexicons, locales and tests", /packages\/corpus\/data\/[^]*packages\/engine\/lexicon\/[^]*locales[^]*test file/],
    ["reads only train", /except train\//],
    ["never applies a diff", /never apply a lexicon diff/i],
  ])("%s", (_name, pattern) => {
    expect(prompt()).toMatch(pattern);
  });
  test("names no real agency and holds no digit run", () => {
    expect(prompt()).not.toMatch(/\d{6}/);
  });
});
