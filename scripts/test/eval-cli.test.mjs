// R12.1, R12.3, R12.4: the evaluator and its heldout guard. Everything runs on temporary
// folders with a fake engine; the real heldout data is never opened.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { readSplit } from "../lib/corpus-io.mjs";
import { MAX_HELDOUT_RUNS, runEval } from "../eval.mjs";
import { benign, makeCorpus, scam, writeJsonl } from "./helpers/corpus-fixtures.mjs";

const SECRET_TEXT = "ZZSECRETTURNZZ";

const fakeEngine = {
  initialState: (id) => ({ id, n: 0 }),
  step: (state, input) => ({
    state: { ...state, n: state.n + 1 },
    verdict: { stage: state.n >= 3 ? 4 : 0, risk: 0 },
    events: state.n === 1 ? [{ type: "cut_in" }] : [],
  }),
};

function setup({ runs = [], dirty = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), "keen-eval-"));
  const dataDir = makeCorpus();
  for (const split of ["train", "dev", "heldout"]) {
    writeJsonl(dataDir, split, "bank_kyc", [
      scam({ id: `bank_kyc-en-0${split.length}`, money_turn: 4 }),
      benign({ id: `benign-delivery-en-0${split.length}` }),
    ]);
  }
  const runsPath = join(root, "heldout-runs.json");
  writeFileSync(runsPath, `${JSON.stringify({ maxRuns: MAX_HELDOUT_RUNS, runs }, null, 2)}\n`);
  const outDir = join(root, "eval");
  const reads = [];
  const deps = {
    engine: fakeEngine,
    dataDir,
    runsPath,
    outDir,
    git: { head: () => "abc1234", engineDirty: () => dirty },
    clock: () => "2026-12-01T10:00:00.000Z",
    configHash: () => "c0ffee",
    readSplit: (dir, split) => {
      reads.push({ split, runsAtRead: JSON.parse(readFileSync(runsPath, "utf8")).runs.length });
      return readSplit(dir, split);
    },
  };
  return { deps, reads, runsPath, outDir };
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const oldRun = (n) => ({ run: n, at: "2026-11-30T00:00:00.000Z", commit: "deadbee", configSha256: "aa" });

describe("train and dev runs", () => {
  test("write docs/eval/<split>.json with metrics and per-script records, and leave the run log alone", async () => {
    const { deps, runsPath, outDir } = setup();
    const result = await runEval({ ...deps, split: "dev" });
    expect(result.code).toBe(0);
    const out = readJson(join(outDir, "dev.json"));
    expect(out.split).toBe("dev");
    expect(out.scripts).toBe(2);
    expect(out.configSha256).toBe("c0ffee");
    expect(out.overall.scam).toEqual({ n: 1, warned: 1, recall: 1 });
    expect(out.overall.benign.falseKeenRate).toBe(0);
    expect(out.records.map((r) => r.id).sort()).toEqual(["bank_kyc-en-03", "benign-delivery-en-03"]);
    expect(readJson(runsPath).runs).toEqual([]);
  });

  test("do not need a clean engine tree", async () => {
    const { deps } = setup({ dirty: true });
    expect((await runEval({ ...deps, split: "train" })).code).toBe(0);
  });

  test("the output is byte-identical on a second run", async () => {
    const { deps, outDir } = setup();
    await runEval({ ...deps, split: "dev" });
    const first = readFileSync(join(outDir, "dev.json"), "utf8");
    await runEval({ ...deps, split: "dev" });
    expect(readFileSync(join(outDir, "dev.json"), "utf8")).toBe(first);
  });

  test("an invalid script stops the run with exit 1, naming file and line but no turn text", async () => {
    const { deps, outDir } = setup();
    writeFileSync(join(deps.dataDir, "dev", "bank_kyc.jsonl"), `${JSON.stringify({ id: "x", turns: [{ text: SECRET_TEXT }] })}\n`);
    const result = await runEval({ ...deps, split: "dev" });
    expect(result.code).toBe(1);
    expect(result.message).toContain("dev/bank_kyc.jsonl:1");
    expect(result.message).not.toContain(SECRET_TEXT);
    expect(existsSync(join(outDir, "dev.json"))).toBe(false);
  });

  test("an unknown split is a usage error", async () => {
    const { deps } = setup();
    expect((await runEval({ ...deps, split: "all" })).code).toBe(1);
  });
});

describe("heldout guard", () => {
  test("a 4th heldout run is refused with exit 2 before any heldout read, and writes nothing", async () => {
    const runs = [oldRun(1), oldRun(2), oldRun(3)];
    const { deps, reads, runsPath, outDir } = setup({ runs });
    const result = await runEval({ ...deps, split: "heldout" });
    expect(result.code).toBe(2);
    expect(reads).toEqual([]);
    expect(readJson(runsPath).runs).toEqual(runs);
    expect(existsSync(join(outDir, "heldout.json"))).toBe(false);
  });

  test("a dirty packages/engine tree is refused with exit 2 before any heldout read and records no run", async () => {
    const { deps, reads, runsPath, outDir } = setup({ dirty: true });
    const result = await runEval({ ...deps, split: "heldout" });
    expect(result.code).toBe(2);
    expect(result.message).toContain("uncommitted");
    expect(reads).toEqual([]);
    expect(readJson(runsPath).runs).toEqual([]);
    expect(existsSync(join(outDir, "heldout.json"))).toBe(false);
  });

  test("the run is recorded, with commit and config hash, before heldout is read", async () => {
    const { deps, reads, runsPath } = setup({ runs: [oldRun(1)] });
    const result = await runEval({ ...deps, split: "heldout" });
    expect(result.code).toBe(0);
    expect(reads).toEqual([{ split: "heldout", runsAtRead: 2 }]);
    expect(readJson(runsPath).runs.at(-1)).toEqual({
      run: 2,
      at: "2026-12-01T10:00:00.000Z",
      commit: "abc1234",
      configSha256: "c0ffee",
    });
    expect(readJson(runsPath).maxRuns).toBe(3);
  });

  test("the third run is allowed and the fourth is not", async () => {
    const { deps, runsPath } = setup({ runs: [oldRun(1), oldRun(2)] });
    expect((await runEval({ ...deps, split: "heldout" })).code).toBe(0);
    expect(readJson(runsPath).runs).toHaveLength(3);
    expect((await runEval({ ...deps, split: "heldout" })).code).toBe(2);
    expect(readJson(runsPath).runs).toHaveLength(3);
  });

  test("a run that fails after the read still counts", async () => {
    const { deps, runsPath } = setup();
    writeFileSync(join(deps.dataDir, "heldout", "bank_kyc.jsonl"), "not json\n");
    expect((await runEval({ ...deps, split: "heldout" })).code).toBe(1);
    expect(readJson(runsPath).runs).toHaveLength(1);
  });

  test("the heldout output holds aggregates only: no per-script records, ids or text", async () => {
    const { deps, outDir } = setup();
    await runEval({ ...deps, split: "heldout" });
    const raw = readFileSync(join(outDir, "heldout.json"), "utf8");
    const out = JSON.parse(raw);
    expect(out.records).toBeUndefined();
    expect(raw).not.toContain("bank_kyc-en-");
    expect(raw).not.toContain("benign-delivery-en-");
    expect(raw).not.toContain("ZZUNIQUETEXTZZ");
    expect(out.overall.scam.n).toBe(1);
    expect(out.byLang.en.scam.n).toBe(1);
    expect(out.runs).toBe(1);
  });

  test("a missing run log is a refusal, not an invitation to start over", async () => {
    const { deps, runsPath, reads } = setup();
    writeFileSync(runsPath, "{ broken");
    expect((await runEval({ ...deps, split: "heldout" })).code).toBe(2);
    expect(reads).toEqual([]);
  });
});
