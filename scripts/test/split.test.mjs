// R10.3 to R10.5: the deterministic split, its refusal and its manifest.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { SEED, allocate, buildManifest, mulberry32, splitScripts } from "../lib/split.mjs";
import { makeCorpus, scam, writeJsonl } from "./helpers/corpus-fixtures.mjs";

const CLI = resolve(import.meta.dirname, "../split-corpus.mjs");

function entries(count, family = "bank_kyc", lang = "en", label = "scam") {
  return Array.from({ length: count }, (_, i) => {
    const id = `${family}-${lang}-${String(i + 1).padStart(2, "0")}`;
    return { id, family, lang, label, raw: JSON.stringify({ id }) };
  });
}

function sizes(result) {
  return [result.heldout.length, result.dev.length, result.train.length];
}

describe("allocate", () => {
  test.each([
    [0, [0, 0, 0]],
    [1, [0, 0, 1]],
    [2, [0, 0, 2]],
    [3, [1, 1, 1]],
    [4, [1, 1, 2]],
    [10, [2, 2, 6]],
    [16, [3, 3, 10]],
  ])("a stratum of %i gives heldout, dev, train = %j", (n, expected) => {
    const { heldout, dev, train } = allocate(n);
    expect([heldout, dev, train]).toEqual(expected);
  });
});

describe("mulberry32", () => {
  test("the same seed gives the same sequence in [0, 1)", () => {
    const a = mulberry32(SEED);
    const b = mulberry32(SEED);
    const run = Array.from({ length: 20 }, () => a());
    expect(run).toEqual(Array.from({ length: 20 }, () => b()));
    expect(run.every((x) => x >= 0 && x < 1)).toBe(true);
  });

  test("the seed is 20261129", () => {
    expect(SEED).toBe(20261129);
  });
});

describe("splitScripts", () => {
  const input = [...entries(10), ...entries(3, "bank_kyc", "hi"), ...entries(2, "benign", "en", "benign"), ...entries(1, "job_task")];

  test("the same input twice gives identical output", () => {
    expect(splitScripts(input, SEED)).toEqual(splitScripts(input, SEED));
  });

  test("the order of the input does not change the output", () => {
    expect(splitScripts([...input].reverse(), SEED)).toEqual(splitScripts(input, SEED));
  });

  test("the three splits partition the input", () => {
    const result = splitScripts(input, SEED);
    const ids = [...result.train, ...result.dev, ...result.heldout].map((e) => e.id).sort();
    expect(ids).toEqual(input.map((e) => e.id).sort());
    expect(new Set(ids).size).toBe(input.length);
  });

  test.each([1, 2, 3, 10])("a single stratum of %i scripts gives the documented counts", (n) => {
    const { heldout, dev, train } = allocate(n);
    expect(sizes(splitScripts(entries(n), SEED))).toEqual([heldout, dev, train]);
  });

  test("strata are independent: counts are per family, label and language", () => {
    const result = splitScripts(input, SEED);
    const heldoutKeys = result.heldout.map((e) => `${e.family}-${e.lang}`).sort();
    expect(heldoutKeys).toEqual(["bank_kyc-en", "bank_kyc-en", "bank_kyc-hi"]);
  });

  test("another seed changes the assignment", () => {
    const base = splitScripts(entries(40), SEED).heldout.map((e) => e.id);
    expect(splitScripts(entries(40), SEED + 1).heldout.map((e) => e.id)).not.toEqual(base);
  });

  test("the output does not mutate the input", () => {
    const copy = structuredClone(input);
    splitScripts(input, SEED);
    expect(input).toEqual(copy);
  });
});

describe("buildManifest", () => {
  test("holds seed, ratios, counts and hashes, and no timestamp", () => {
    const result = splitScripts(entries(10), SEED);
    const manifest = buildManifest(entries(10), result);
    expect(manifest.seed).toBe(SEED);
    expect(manifest.ratios).toEqual({ train: 0.6, dev: 0.2, heldout: 0.2 });
    expect(manifest.source.count).toBe(10);
    expect(manifest.splits.heldout.count).toBe(2);
    expect(manifest.splits.heldout.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(manifest)).not.toMatch(/20\d\d-\d\d-\d\dT/);
  });
});

function runCli(dataDir, ...flags) {
  return spawnSync("node", [CLI, "--data", dataDir, ...flags], { encoding: "utf8" });
}

function snapshot(dataDir) {
  const files = {};
  for (const sub of ["all", "train", "dev", "heldout"]) {
    for (const name of readdirSync(join(dataDir, sub)).sort()) {
      files[`${sub}/${name}`] = readFileSync(join(dataDir, sub, name), "utf8");
    }
  }
  files.manifest = existsSync(join(dataDir, "split-manifest.json"));
  return files;
}

function seeded() {
  const dataDir = makeCorpus();
  const rows = (family, lang, n) =>
    Array.from({ length: n }, (_, i) => scam({ id: `${family}-${lang}-${String(i + 1).padStart(2, "0")}`, family, lang }));
  writeJsonl(dataDir, "all", "bank_kyc", [...rows("bank_kyc", "en", 4), ...rows("bank_kyc", "hi", 3)]);
  writeJsonl(dataDir, "all", "job_task", rows("job_task", "en", 10));
  return dataDir;
}

describe("split-corpus CLI", () => {
  test("writes the splits and a manifest, byte-identical on two runs", () => {
    const a = seeded();
    const b = seeded();
    expect(runCli(a).status).toBe(0);
    expect(runCli(b).status).toBe(0);
    expect(snapshot(a)).toEqual(snapshot(b));
    const manifest = JSON.parse(readFileSync(join(a, "split-manifest.json"), "utf8"));
    expect(manifest.splits.heldout.count + manifest.splits.dev.count + manifest.splits.train.count).toBe(17);
    expect(readFileSync(join(a, "heldout", "job_task.jsonl"), "utf8").trim().split("\n")).toHaveLength(2);
  });

  test("--dry-run writes nothing", () => {
    const dataDir = seeded();
    const before = snapshot(dataDir);
    const result = runCli(dataDir, "--dry-run");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("heldout");
    expect(snapshot(dataDir)).toEqual(before);
  });

  test("refuses with exit 2 when a split folder holds any file but .gitkeep, writing nothing", () => {
    for (const split of ["train", "dev", "heldout"]) {
      const dataDir = seeded();
      writeFileSync(join(dataDir, split, "stray.jsonl"), "");
      const before = snapshot(dataDir);
      expect(runCli(dataDir).status).toBe(2);
      expect(snapshot(dataDir)).toEqual(before);
    }
  });

  test("a second real run refuses with exit 2 and changes nothing", () => {
    const dataDir = seeded();
    expect(runCli(dataDir).status).toBe(0);
    const before = snapshot(dataDir);
    expect(runCli(dataDir).status).toBe(2);
    expect(snapshot(dataDir)).toEqual(before);
  });

  test("refuses when a manifest exists even if the split folders were emptied", () => {
    const dataDir = seeded();
    writeFileSync(join(dataDir, "split-manifest.json"), "{}\n");
    expect(runCli(dataDir).status).toBe(2);
    expect(readdirSync(join(dataDir, "heldout"))).toEqual([".gitkeep"]);
  });

  test("an unreadable line in data/all exits 1 and writes nothing", () => {
    const dataDir = seeded();
    writeJsonl(dataDir, "all", "broken", ["{nope"]);
    const before = snapshot(dataDir);
    expect(runCli(dataDir).status).toBe(1);
    expect(snapshot(dataDir)).toEqual(before);
  });
});
