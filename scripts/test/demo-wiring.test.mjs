// replay-graveyard 2.2: validate-demo is wired into the package scripts, CI, the corpus package and docs.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { renderDatasheet } from "../lib/datasheet.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFileSync(resolve(ROOT, path), "utf8");

describe("validate-demo wiring", () => {
  test("root package.json has the validate-demo script", () => {
    expect(JSON.parse(read("package.json")).scripts["validate-demo"]).toBe("node scripts/validate-demo.mjs");
  });
  test("CI runs pnpm validate-demo", () => {
    expect(read(".github/workflows/ci.yml")).toContain("pnpm validate-demo");
  });
  test("the corpus package ships demo/ and exports only the demo file", () => {
    const pkg = JSON.parse(read("packages/corpus/package.json"));
    expect(pkg.files).toContain("demo");
    expect(Object.keys(pkg.exports)).toContain("./demo/demo.jsonl");
    expect(Object.keys(pkg.exports).some((key) => key.includes("data"))).toBe(false);
  });
  test("SCHEMA.md and the generated datasheet both have a Demo scripts section", () => {
    expect(read("packages/corpus/SCHEMA.md")).toContain("## Demo scripts");
    const rows = [];
    const sheet = renderDatasheet({ all: rows, splits: { train: [], dev: [], heldout: [] }, manifest: { seed: 1, ratios: { train: 0.6, dev: 0.2, heldout: 0.2 }, splits: { train: { sha256: "x" }, dev: { sha256: "x" }, heldout: { sha256: "x" } } } });
    expect(sheet).toContain("## Demo scripts");
    expect(read("packages/corpus/datasheet.md")).toContain("## Demo scripts");
  });
});
