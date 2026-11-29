// The datasheet counts come from the data, never from hand-typed numbers.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { renderDatasheet } from "../lib/datasheet.mjs";
import { SEED, buildManifest, splitScripts } from "../lib/split.mjs";
import { benign, makeCorpus, scam, splitCorpus, writeJsonl } from "./helpers/corpus-fixtures.mjs";

const CLI = resolve(import.meta.dirname, "../split-corpus.mjs");

function jobScripts() {
  const pad = (i) => String(i).padStart(2, "0");
  const english = Array.from({ length: 10 }, (_, i) => scam({ id: `job_task-en-${pad(i + 1)}`, family: "job_task" }));
  const hindi = Array.from({ length: 3 }, (_, i) =>
    scam({ id: `job_task-hi-${pad(i + 1)}`, family: "job_task", lang: "hi", script: "native", review: "pending" }),
  );
  return [...english, ...hindi];
}

function scripts() {
  const tamil = benign({ id: "benign-delivery-ta-01", lang: "ta", script: "latin", review: "pending" });
  return [...jobScripts(), tamil].map((row) => ({ ...row, raw: JSON.stringify(row) }));
}

function render(rows = scripts()) {
  const result = splitScripts(rows, SEED);
  return renderDatasheet({ all: rows, splits: result, manifest: buildManifest(rows, result) });
}

describe("renderDatasheet", () => {
  test("states the totals, languages and review counts computed from the data", () => {
    const text = render();
    expect(text).toContain("14 scripts: 13 scam and 1 benign");
    expect(text).toMatch(/\| en \| 10 \| 10 \| 0 \|/);
    expect(text).toMatch(/\| hi \| 3 \| 0 \| 3 \|/);
    expect(text).toMatch(/\| ta \| 1 \| 0 \| 1 \|/);
  });

  test("lists every family with per-language counts, and benign kinds", () => {
    const text = render();
    expect(text).toMatch(/\| job_task \| 10 \| 3 \| 0 \| 13 \|/);
    expect(text).toMatch(/\| delivery \| 0 \| 0 \| 1 \| 1 \|/);
  });

  test("gives the split sizes, the seed and the heldout hash", () => {
    const rows = scripts();
    const result = splitScripts(rows, SEED);
    const text = render(rows);
    expect(text).toContain("20261129");
    expect(text).toMatch(new RegExp(`\\| heldout \\| ${result.heldout.length} \\|`));
    expect(text).toContain(buildManifest(rows, result).splits.heldout.sha256);
  });

  test("reports the actual shares after rounding, computed from the split", () => {
    const rows = scripts();
    const result = splitScripts(rows, SEED);
    const share = (name) => Math.round((100 * result[name].length) / rows.length);
    const expected = `actual shares of ${share("train")}% train, ${share("dev")}% dev, ${share("heldout")}% heldout`;
    expect(render(rows)).toContain(expected);
  });

  test("names the license, provenance, intended use, misuse risks and review status", () => {
    const text = render();
    for (const needle of ["CC BY 4.0", "synthetic", "Intended use", "Misuse risks", "Review status"]) {
      expect(text).toContain(needle);
    }
  });

  test("is deterministic and carries no date", () => {
    expect(render()).toBe(render());
    expect(render()).not.toMatch(/20\d\d-\d\d-\d\d/);
  });

  test("changes when the data changes", () => {
    expect(render(scripts().slice(1))).not.toBe(render());
  });
});

describe("split-corpus writes and refreshes the datasheet", () => {
  const sheet = (dataDir) => join(dataDir, "..", "datasheet.md");
  const cli = (dataDir, ...flags) => spawnSync("node", [CLI, "--data", dataDir, ...flags], { encoding: "utf8" });

  test("a real run writes the datasheet next to data/", () => {
    const dataDir = makeCorpus();
    writeJsonl(dataDir, "all", "job_task", jobScripts());
    expect(cli(dataDir).status).toBe(0);
    expect(readFileSync(sheet(dataDir), "utf8")).toContain("13 scripts: 13 scam and 0 benign");
  });

  test("--dry-run writes no datasheet", () => {
    const dataDir = makeCorpus();
    writeJsonl(dataDir, "all", "job_task", jobScripts());
    expect(cli(dataDir, "--dry-run").status).toBe(0);
    expect(existsSync(sheet(dataDir))).toBe(false);
  });

  test("--datasheet regenerates it from the data on disk and touches no split file", () => {
    const dataDir = splitCorpus();
    const heldoutFile = join(dataDir, "heldout", "job_task.jsonl");
    const before = readFileSync(heldoutFile, "utf8");
    writeFileSync(sheet(dataDir), "stale");
    expect(cli(dataDir, "--datasheet").status).toBe(0);
    expect(readFileSync(sheet(dataDir), "utf8")).toContain("17 scripts: 17 scam and 0 benign");
    expect(readFileSync(heldoutFile, "utf8")).toBe(before);
  });

  test("--datasheet before a split exits 2 and writes nothing", () => {
    const dataDir = makeCorpus();
    writeJsonl(dataDir, "all", "job_task", jobScripts());
    expect(cli(dataDir, "--datasheet").status).toBe(2);
    expect(existsSync(sheet(dataDir))).toBe(false);
  });
});
