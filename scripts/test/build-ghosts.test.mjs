// replay-graveyard 10.2: the ghost list for Rehearsal comes from train only, scam scripts with
// review "done", one per family and language, one default per language.
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { buildGhosts, checkGhosts } from "../lib/ghosts.mjs";
import { readSplit } from "../lib/corpus-io.mjs";
import { benign, makeCorpus, scam, turns, writeJsonl } from "./helpers/corpus-fixtures.mjs";

const CLI = resolve(import.meta.dirname, "../build-ghosts.mjs");
const REAL_DATA = resolve(import.meta.dirname, "../../packages/corpus/data");
const REAL_OUT = resolve(import.meta.dirname, "../../apps/web/src/rehearsal/ghosts.json");
const pad = (n) => String(n).padStart(2, "0");
const one = (family, lang, n, over = {}) => scam({ id: `${family}-${lang}-${pad(n)}`, family, lang, ...over });
const entries = (scripts) => scripts.map((value, i) => ({ file: "train/x.jsonl", line: i + 1, raw: JSON.stringify(value), value }));

describe("buildGhosts", () => {
  test("keeps scam scripts with review done, the first id of each family and language", () => {
    const file = buildGhosts(entries([
      one("bank_kyc", "en", 4), one("bank_kyc", "en", 3), one("job_task", "en", 3),
      one("bank_kyc", "hi", 1, { review: "pending", script: "native" }),
      benign({ id: "benign-delivery-en-01" }),
    ]));
    expect(file.ghosts.map((g) => g.id)).toEqual(["bank_kyc-en-03", "job_task-en-03"]);
    expect(file.source).toBe("train");
  });
  test("drops pending Hindi and Tamil, so a language with no reviewed script has no ghost and no default", () => {
    const file = buildGhosts(entries([one("bank_kyc", "en", 1), one("bank_kyc", "hi", 1, { review: "pending" }), one("job_task", "ta", 2, { review: "pending" })]));
    expect(Object.keys(file.defaults)).toEqual(["en"]);
    expect(file.ghosts.map((g) => g.lang)).toEqual(["en"]);
  });
  test("the default of a language is digital_arrest when it has one, else the first family in the fixed order", () => {
    const a = buildGhosts(entries([one("job_task", "en", 1), one("digital_arrest", "en", 2), one("bank_kyc", "en", 1)]));
    expect(a.defaults).toEqual({ en: "digital_arrest-en-02" });
    const b = buildGhosts(entries([one("job_task", "en", 1), one("bank_kyc", "en", 1)]));
    expect(b.defaults).toEqual({ en: "bank_kyc-en-01" });
  });
  test("keeps speaker, text, and the stage marks, and drops time", () => {
    const [ghost] = buildGhosts(entries([one("bank_kyc", "en", 1)])).ghosts;
    expect(ghost?.turns[0]).toEqual({ speaker: "caller", text: turns()[0].text });
    expect(ghost?.marks).toEqual([{ turn: 0, stage: 1 }, { turn: 2, stage: 5 }]);
    expect(Object.keys(ghost ?? {}).sort()).toEqual(["family", "id", "lang", "marks", "script", "turns"]);
  });
  test("is deterministic, whatever order the entries arrive in", () => {
    const list = [one("job_task", "en", 1), one("bank_kyc", "en", 1), one("electricity", "en", 2)];
    expect(buildGhosts(entries(list))).toEqual(buildGhosts(entries([...list].reverse())));
  });
  test("does not change its input", () => {
    const input = entries([one("bank_kyc", "en", 1)]);
    const copy = JSON.parse(JSON.stringify(input));
    buildGhosts(input);
    expect(input).toEqual(copy);
  });
});

describe("checkGhosts", () => {
  const train = new Set(["bank_kyc-en-01", "job_task-en-01"]);
  const good = () => buildGhosts(entries([one("bank_kyc", "en", 1)]));
  test("accepts a file made from train ids", () => {
    expect(checkGhosts(good(), train)).toEqual([]);
  });
  test("fails on an id that is not in train, naming the id", () => {
    const file = good();
    const bad = { ...file, ghosts: [{ ...file.ghosts[0], id: "bank_kyc-en-09" }] };
    expect(checkGhosts(bad, train)).toContainEqual({ rule: "not-train", detail: "bank_kyc-en-09" });
  });
  test("fails on a default that names no ghost, and on a malformed file", () => {
    const file = good();
    expect(checkGhosts({ ...file, defaults: { en: "job_task-en-01" } }, train).map((f) => f.rule)).toContain("default-missing");
    expect(checkGhosts({ nope: true }, train).map((f) => f.rule)).toEqual(["schema"]);
  });
});

function fixtureCorpus() {
  const dataDir = makeCorpus();
  writeJsonl(dataDir, "train", "bank_kyc", [one("bank_kyc", "en", 1), one("digital_arrest", "en", 1)]);
  writeJsonl(dataDir, "dev", "bank_kyc", [one("job_task", "en", 7)]);
  writeJsonl(dataDir, "heldout", "bank_kyc", [one("electricity", "en", 8)]);
  return dataDir;
}
const run = (args) => spawnSync("node", [CLI, ...args], { encoding: "utf8" });

describe("scripts/build-ghosts.mjs", () => {
  test("writes the file from train only, and works when dev and heldout cannot be opened at all", () => {
    const dataDir = fixtureCorpus();
    const out = join(mkdtempSync(join(tmpdir(), "keen-ghosts-")), "ghosts.json");
    for (const split of ["dev", "heldout"]) chmodSync(join(dataDir, split), 0o000);
    try {
      const result = run(["--data", dataDir, "--out", out]);
      expect(result.status, result.stderr).toBe(0);
    } finally {
      for (const split of ["dev", "heldout"]) chmodSync(join(dataDir, split), 0o755);
    }
    const written = JSON.parse(readFileSync(out, "utf8"));
    expect(written.ghosts.map((g) => g.id)).toEqual(["digital_arrest-en-01", "bank_kyc-en-01"]);
    expect(written.defaults).toEqual({ en: "digital_arrest-en-01" });
  });
  test("--check exits 0 when the file is current and 1 when it is stale or names a non-train id", () => {
    const dataDir = fixtureCorpus();
    const out = join(mkdtempSync(join(tmpdir(), "keen-ghosts-")), "ghosts.json");
    expect(run(["--data", dataDir, "--out", out, "--check"]).status).toBe(1); // missing file
    expect(run(["--data", dataDir, "--out", out]).status).toBe(0);
    expect(run(["--data", dataDir, "--out", out, "--check"]).status).toBe(0);
    const file = JSON.parse(readFileSync(out, "utf8"));
    writeFileSync(out, JSON.stringify({ ...file, ghosts: [{ ...file.ghosts[0], id: "job_task-en-07" }, ...file.ghosts.slice(1)] }, null, 2));
    const stale = run(["--data", dataDir, "--out", out, "--check"]);
    expect(stale.status).toBe(1);
    expect(stale.stderr).toContain("job_task-en-07");
  });
  test("a usage mistake exits 2 and writes nothing", () => {
    expect(run(["--bogus"]).status).toBe(2);
  });
});

describe("the committed ghosts.json", () => {
  test("is current, made from train ids only, and is not stale", () => {
    const result = run(["--data", REAL_DATA, "--out", REAL_OUT, "--check"]);
    expect(result.status, result.stderr).toBe(0);
  });
  test("holds only English ghosts until Hindi and Tamil scripts are reviewed", () => {
    const train = readSplit(REAL_DATA, "train").map((e) => e.value);
    const reviewedLangs = new Set(train.filter((s) => s.label === "scam" && s.review === "done").map((s) => s.lang));
    const file = JSON.parse(readFileSync(REAL_OUT, "utf8"));
    expect(new Set(file.ghosts.map((g) => g.lang))).toEqual(reviewedLangs);
  });
});
