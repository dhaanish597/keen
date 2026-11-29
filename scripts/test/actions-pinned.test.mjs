// Security S12: every third-party GitHub Action is pinned to a full commit SHA, with the version
// tag as a trailing comment, so a moved tag cannot change what CI runs.
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";
const DIR = resolve(import.meta.dirname, "../../.github/workflows");
const PINNED = /^[\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+(\.\d+){0,2}$/;
function usesLines(text) {
  return text.split("\n").map((line) => /^\s*(?:-\s+)?uses:\s*(.+?)\s*$/.exec(line)?.[1]).filter((value) => value !== undefined);
}
describe("usesLines and the pin pattern", () => {
  test("accept a SHA with a version comment", () => {
    expect(PINNED.test("actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7")).toBe(true);
  });
  test.each(["actions/checkout@v7", "actions/checkout@main", "actions/checkout@3d3c42e # v7", "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1", "actions/checkout@3D3C42E5AAC5BA805825DA76410C181273BA90B1 # v7"])("refuse %s", (value) => {
    expect(PINNED.test(value)).toBe(false);
  });
  test("finds uses: in list items and plain keys", () => {
    expect(usesLines("steps:\n  - uses: a/b@v1\n    with:\n      x: 1\n  - name: n\n    uses: c/d@v2\n")).toEqual(["a/b@v1", "c/d@v2"]);
  });
});
describe("workflows", () => {
  const files = readdirSync(DIR).filter((name) => /\.ya?ml$/.test(name));
  test("there are workflows to check", () => {
    expect(files).toEqual(expect.arrayContaining(["ci.yml", "monitor.yml", "fresh-clone.yml"]));
  });
  test.each(files)("%s pins every action to a full commit SHA", (name) => {
    const uses = usesLines(readFileSync(resolve(DIR, name), "utf8"));
    expect(uses.length).toBeGreaterThan(0);
    expect(uses.filter((value) => !PINNED.test(value))).toEqual([]);
  });
});
