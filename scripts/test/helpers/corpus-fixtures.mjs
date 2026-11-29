// Builders for temporary corpus folders used by the validator and splitter tests.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const MARKER = "ZZUNIQUETEXTZZ";

export function turns(count = 6, text = MARKER) {
  return Array.from({ length: count }, (_, i) => ({
    speaker: i % 2 === 0 ? "caller" : "user",
    text: `${text} ${i}`,
    t: i * 5,
  }));
}

export function scam(overrides = {}) {
  return {
    id: "bank_kyc-en-01",
    family: "bank_kyc",
    lang: "en",
    script: "latin",
    label: "scam",
    turns: turns(),
    stage_marks: [{ turn: 0, stage: 1 }, { turn: 2, stage: 5 }],
    money_turn: 2,
    review: "done",
    ...overrides,
  };
}

export function benign(overrides = {}) {
  return {
    id: "benign-delivery-en-01",
    family: "benign",
    lang: "en",
    script: "latin",
    label: "benign",
    benign_kind: "delivery",
    turns: turns(),
    stage_marks: [],
    money_turn: null,
    review: "done",
    ...overrides,
  };
}

export function makeCorpus() {
  const dir = mkdtempSync(join(tmpdir(), "keen-corpus-"));
  for (const sub of ["all", "train", "dev", "heldout"]) {
    mkdirSync(join(dir, "data", sub), { recursive: true });
    writeFileSync(join(dir, "data", sub, ".gitkeep"), "");
  }
  return join(dir, "data");
}

export function writeJsonl(dataDir, split, name, scripts) {
  const lines = scripts.map((s) => (typeof s === "string" ? s : JSON.stringify(s)));
  writeFileSync(join(dataDir, split, `${name}.jsonl`), `${lines.join("\n")}\n`);
}

/** A fake redactor: replaces runs of six or more digits, like the real one does. */
export const fakeRedact = (text) => text.replace(/\d{6,}/g, "[NUM]");

/** A data folder in `all/` with 17 valid scripts, split by the real CLI. */
export function splitCorpus() {
  const dataDir = makeCorpus();
  const rows = (family, lang, n) =>
    Array.from({ length: n }, (_, i) => scam({ id: `${family}-${lang}-${String(i + 1).padStart(2, "0")}`, family, lang }));
  writeJsonl(dataDir, "all", "bank_kyc", [...rows("bank_kyc", "en", 4), ...rows("bank_kyc", "hi", 3)]);
  writeJsonl(dataDir, "all", "job_task", rows("job_task", "en", 10));
  const cli = join(import.meta.dirname, "../../split-corpus.mjs");
  const run = spawnSync("node", [cli, "--data", dataDir], { encoding: "utf8" });
  if (run.status !== 0) throw new Error(`split failed: ${run.stderr}`);
  return dataDir;
}
