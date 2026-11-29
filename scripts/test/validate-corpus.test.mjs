// R10.1 and R10.2: one fixture per validation rule; messages carry file, line and
// rule but never turn text.
import { describe, expect, test } from "vitest";
import { formatFailure, validateCorpus } from "../lib/corpus-validate.mjs";
import { MARKER, benign, fakeRedact, makeCorpus, scam, turns, writeJsonl } from "./helpers/corpus-fixtures.mjs";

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
