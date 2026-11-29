// R10.1 and R10.2: one fixture per validation rule; messages carry file, line and
// rule but never turn text.
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { formatFailure, validateCorpus } from "../lib/corpus-validate.mjs";
import { MARKER, benign, fakeRedact, makeCorpus, scam, splitCorpus, turns, writeJsonl } from "./helpers/corpus-fixtures.mjs";

function run(scripts, extra = {}) {
  const dataDir = makeCorpus();
  writeJsonl(dataDir, "all", "bank_kyc", scripts);
  return validateCorpus({ dataDir, redact: fakeRedact, ...extra });
}

function rules(failures) {
  return failures.map((f) => f.rule);
}

describe("R10.1 validation rules", () => {
  test("a valid scam and a valid benign script pass", () => {
    expect(run([scam(), benign()])).toEqual([]);
  });

  test("a line that is not JSON fails with rule json-parse", () => {
    const failures = run(["{not json"]);
    expect(rules(failures)).toEqual(["json-parse"]);
    expect(failures[0]).toMatchObject({ file: "all/bank_kyc.jsonl", line: 1 });
  });

  test("an unknown field fails the strict schema", () => {
    expect(rules(run([scam({ extra: 1 })]))).toEqual(["schema"]);
  });

  test("a bad enum value fails the schema", () => {
    expect(rules(run([scam({ lang: "fr", id: "bank_kyc-fr-01" })]))).toContain("schema");
  });

  test("a duplicate id fails on the second occurrence", () => {
    const failures = run([scam(), scam()]);
    expect(failures).toEqual([{ file: "all/bank_kyc.jsonl", line: 2, rule: "duplicate-id" }]);
  });

  test("a duplicate id across two files of the same folder fails", () => {
    const dataDir = makeCorpus();
    writeJsonl(dataDir, "all", "a", [scam()]);
    writeJsonl(dataDir, "all", "b", [scam()]);
    expect(rules(validateCorpus({ dataDir, redact: fakeRedact }))).toEqual(["duplicate-id"]);
  });

  test("an id that does not match family, language and kind fails", () => {
    expect(rules(run([scam({ id: "bank_kyc-hi-01" })]))).toEqual(["id-mismatch"]);
    expect(rules(run([benign({ id: "benign-appointment-en-01" })]))).toEqual(["id-mismatch"]);
    expect(rules(run([scam({ id: "bank_kyc-en-1" })]))).toEqual(["id-mismatch"]);
  });

  test("a family, label or benign_kind that disagree fail with label-family", () => {
    expect(rules(run([scam({ label: "benign" })]))).toContain("label-family");
    expect(rules(run([benign({ benign_kind: undefined })]))).toContain("label-family");
    expect(rules(run([scam({ benign_kind: "delivery" })]))).toContain("label-family");
  });

  test("fewer than 6 turns fails", () => {
    expect(rules(run([scam({ turns: turns(5), money_turn: 2 })]))).toEqual(["turn-count"]);
  });

  test("non-increasing t fails, equal t included", () => {
    const flat = turns().map((turn) => ({ ...turn, t: 4 }));
    expect(rules(run([scam({ turns: flat })]))).toEqual(["time-order"]);
    const back = turns().map((turn, i) => ({ ...turn, t: i === 3 ? 1 : turn.t }));
    expect(rules(run([scam({ turns: back })]))).toEqual(["time-order"]);
  });

  test("an index out of range fails for stage_marks and money_turn", () => {
    expect(rules(run([scam({ stage_marks: [{ turn: 6, stage: 1 }] })]))).toEqual(["index-range"]);
    expect(rules(run([scam({ money_turn: 6 })]))).toEqual(["index-range"]);
  });

  test("a scam with a null money_turn fails", () => {
    expect(rules(run([scam({ money_turn: null })]))).toEqual(["money-turn"]);
  });

  test("a scam whose money_turn is a user turn fails", () => {
    expect(rules(run([scam({ money_turn: 1 })]))).toEqual(["money-turn"]);
  });

  test("a benign script with stage marks or a money_turn fails", () => {
    expect(rules(run([benign({ stage_marks: [{ turn: 0, stage: 1 }] })]))).toEqual(["benign-marks"]);
    expect(rules(run([benign({ money_turn: 0 })]))).toEqual(["benign-marks"]);
  });

  test("turn text that redact changes fails", () => {
    const dirty = turns().map((turn, i) => (i === 4 ? { ...turn, text: "send 123456789 now" } : turn));
    expect(rules(run([scam({ turns: dirty })]))).toEqual(["redaction-changes"]);
  });

  test("a script that has several problems reports each rule once", () => {
    const failures = run([scam({ money_turn: null, turns: turns(5) })]);
    expect(new Set(rules(failures))).toEqual(new Set(["turn-count", "money-turn"]));
  });
});

describe("R10.2 failure messages", () => {
  const broken = [
    scam({ id: "bank_kyc-hi-01" }),
    scam({ money_turn: null }),
    scam({ turns: turns(5) }),
    scam({ extra: MARKER }),
    scam({ turns: turns().map((t) => ({ ...t, text: `${MARKER} 99999999`, t: 1 })) }),
  ];

  test.each(broken.map((b, i) => [i, b]))("message %i has file, line, rule and no turn text", (_i, script) => {
    const failures = run([script]);
    expect(failures.length).toBeGreaterThan(0);
    for (const failure of failures) {
      const message = formatFailure(failure);
      expect(message).toContain("all/bank_kyc.jsonl:1");
      expect(message).toContain(failure.rule);
      expect(message).not.toContain(MARKER);
      expect(message).not.toContain("99999999");
    }
  });

  test("a schema failure on a turn names the path, not the text", () => {
    const bad = turns().map((turn, i) => (i === 2 ? { ...turn, text: 42 } : turn));
    const [failure] = run([scam({ turns: bad })]);
    expect(formatFailure(failure)).toMatch(/schema.*turns\.2\.text/);
  });
});

describe("R10.5 manifest checks", () => {
  const read = (dataDir, rel) => readFileSync(join(dataDir, rel), "utf8");
  const check = (dataDir) => validateCorpus({ dataDir, redact: fakeRedact });

  test("a corpus with no split and no manifest passes", () => {
    expect(run([scam()])).toEqual([]);
  });

  test("a freshly split corpus passes", () => {
    expect(check(splitCorpus())).toEqual([]);
  });

  test("split files without a manifest fail", () => {
    const dataDir = splitCorpus();
    rmSync(join(dataDir, "split-manifest.json"));
    expect(rules(check(dataDir))).toContain("manifest-missing");
  });

  test("a manifest that does not parse fails", () => {
    const dataDir = splitCorpus();
    writeFileSync(join(dataDir, "split-manifest.json"), "{}");
    expect(rules(check(dataDir))).toContain("manifest-invalid");
  });

  test("a script in all that is in no split fails as missing", () => {
    const dataDir = splitCorpus();
    const extra = scam({ id: "job_task-en-11", family: "job_task" });
    appendFileSync(join(dataDir, "all", "job_task.jsonl"), `${JSON.stringify(extra)}\n`);
    expect(check(dataDir)).toEqual([{ file: "all/job_task.jsonl", line: 11, rule: "split-missing-script" }]);
  });

  test("a script in a split that is not in all fails as extra", () => {
    const dataDir = splitCorpus();
    const extra = scam({ id: "job_task-en-12", family: "job_task" });
    appendFileSync(join(dataDir, "train", "job_task.jsonl"), `${JSON.stringify(extra)}\n`);
    const failures = check(dataDir);
    expect(failures.map((f) => f.rule)).toEqual(["split-extra-script"]);
    expect(failures[0].file).toBe("train/job_task.jsonl");
  });

  test("a script in two splits fails", () => {
    const dataDir = splitCorpus();
    const [first] = read(dataDir, "heldout/job_task.jsonl").split("\n");
    appendFileSync(join(dataDir, "dev", "job_task.jsonl"), `${first}\n`);
    expect(rules(check(dataDir))).toEqual(["split-overlap"]);
  });

  test("an edited heldout line fails the line check and the heldout hash", () => {
    const dataDir = splitCorpus();
    const path = join(dataDir, "heldout", "job_task.jsonl");
    writeFileSync(path, read(dataDir, "heldout/job_task.jsonl").replace('"review":"done"', '"review":"pending"'));
    expect(new Set(rules(check(dataDir)))).toEqual(new Set(["split-line-mismatch", "heldout-hash"]));
  });

  test("editing the same line in all and heldout still fails the heldout hash", () => {
    const dataDir = splitCorpus();
    const [line] = read(dataDir, "heldout/job_task.jsonl").split("\n");
    const edited = line.replace('"review":"done"', '"review":"pending"');
    for (const rel of ["all/job_task.jsonl", "heldout/job_task.jsonl"]) {
      writeFileSync(join(dataDir, rel), read(dataDir, rel).replace(line, edited));
    }
    expect(rules(check(dataDir))).toEqual(["heldout-hash"]);
  });

  test("an edited train line fails the line check", () => {
    const dataDir = splitCorpus();
    writeFileSync(join(dataDir, "train", "job_task.jsonl"), read(dataDir, "train/job_task.jsonl").replace('"done"', '"pending"'));
    expect(rules(check(dataDir))).toEqual(["split-line-mismatch"]);
  });
});

describe("R2.1 and R10.1 lexicon source check", () => {
  function withLexicon(sources, { raw } = {}) {
    const dataDir = splitCorpus();
    const lexiconDir = join(dataDir, "..", "lexicon");
    mkdirSync(lexiconDir, { recursive: true });
    writeFileSync(join(lexiconDir, "PAYMENT_DEMAND.json"), raw ?? JSON.stringify({ type: "PAYMENT_DEMAND", version: 1, sources, phrases: {} }));
    writeFileSync(join(lexiconDir, "weights.json"), JSON.stringify({ version: 1 }));
    return { dataDir, lexiconDir };
  }

  const idIn = (dataDir, split) => JSON.parse(readFileSync(join(dataDir, split, "job_task.jsonl"), "utf8").split("\n")[0]).id;
  const check = ({ dataDir, lexiconDir }) => validateCorpus({ dataDir, lexiconDir, redact: fakeRedact });

  test("hand passes", () => {
    expect(check(withLexicon(["hand"]))).toEqual([]);
  });

  test("a train id passes", () => {
    const base = withLexicon(["hand"]);
    const id = idIn(base.dataDir, "train");
    writeFileSync(join(base.lexiconDir, "PAYMENT_DEMAND.json"), JSON.stringify({ sources: ["hand", id] }));
    expect(check(base)).toEqual([]);
  });

  test.each(["dev", "heldout"])("an id from %s fails", (split) => {
    const base = withLexicon(["hand"]);
    const id = idIn(base.dataDir, split);
    writeFileSync(join(base.lexiconDir, "PAYMENT_DEMAND.json"), JSON.stringify({ sources: [id] }));
    expect(check(base)).toEqual([{ file: "lexicon/PAYMENT_DEMAND.json", rule: "lexicon-source", detail: "sources.0" }]);
  });

  test("an id that exists nowhere fails", () => {
    expect(rules(check(withLexicon(["bank_kyc-en-99"])))).toEqual(["lexicon-source"]);
  });

  test("a lexicon file that is not JSON or has a bad sources field fails", () => {
    expect(rules(check(withLexicon([], { raw: "{oops" })))).toEqual(["lexicon-source"]);
    expect(rules(check(withLexicon([], { raw: '{"sources":"hand"}' })))).toEqual(["lexicon-source"]);
  });

  test("files without a sources field, such as weights.json, are ignored", () => {
    expect(check(withLexicon(["hand"]))).toEqual([]);
  });

  test("a missing lexicon folder is fine", () => {
    const dataDir = splitCorpus();
    expect(validateCorpus({ dataDir, lexiconDir: join(dataDir, "..", "nope"), redact: fakeRedact })).toEqual([]);
  });

  test("the check reads only train, so it works before a split exists too", () => {
    const dataDir = makeCorpus();
    const lexiconDir = join(dataDir, "..", "lexicon");
    mkdirSync(lexiconDir);
    writeFileSync(join(lexiconDir, "A.json"), JSON.stringify({ sources: ["bank_kyc-en-01"] }));
    expect(rules(validateCorpus({ dataDir, lexiconDir, redact: fakeRedact }))).toEqual(["lexicon-source"]);
  });
});
