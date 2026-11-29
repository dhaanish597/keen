// R10.6, R10.7, R10.8: candidate scripts are checked against CandidateScriptSchema, a turn
// that changes under redaction, an overlap with data/all/ by hash, and a repeated id.
// Messages carry file, line and rule, never turn text.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { formatFailure, validateCandidates } from "../lib/candidate-validate.mjs";
import { MARKER, fakeRedact, makeCorpus, scam, writeJsonl } from "./helpers/corpus-fixtures.mjs";
const SIGNAL_TYPES = [
  "AUTHORITY_CLAIM", "ACCUSATION", "ISOLATION_DEMAND", "URGENCY_THREAT", "VERIFICATION_PRETEXT",
  "CREDENTIAL_REQUEST", "REMOTE_ACCESS", "PAYMENT_DEMAND", "PROMISE_OF_GAIN", "EMOTIONAL_LEVER", "LEGIT_MARKER",
];
const CLI = join(import.meta.dirname, "..", "validate-candidates.mjs");
function candidate(overrides = {}) {
  return {
    ...scam({ id: "cand-rt-slowburn1", family: "tech_support", review: "pending" }),
    candidate: { source: "red-team", date: "2026-11-29", targets: ["AUTHORITY_CLAIM", "REMOTE_ACCESS"], expectedStage: 5 },
    ...overrides,
  };
}
function folders() {
  const root = mkdtempSync(join(tmpdir(), "keen-cand-"));
  const candidatesDir = join(root, "candidates");
  mkdirSync(join(candidatesDir, "red-team"), { recursive: true });
  return { candidatesDir, dataDir: makeCorpus(), put: (name, rows) => writeFileSync(join(candidatesDir, "red-team", name), `${rows.map((r) => (typeof r === "string" ? r : JSON.stringify(r))).join("\n")}\n`) };
}
function run(rows, extra = {}) {
  const f = folders();
  f.put("a.jsonl", rows);
  return validateCandidates({ candidatesDir: f.candidatesDir, dataDir: f.dataDir, redact: fakeRedact, signalTypes: SIGNAL_TYPES, ...extra });
}
const rules = (failures) => failures.map((f) => f.rule);
describe("R10.6 CandidateScriptSchema", () => {
  test("a valid candidate passes", () => {
    expect(run([candidate()])).toEqual([]);
  });
  test("a missing candidates folder is not a failure", () => {
    expect(validateCandidates({ candidatesDir: join(tmpdir(), "keen-none-xyz"), dataDir: makeCorpus(), redact: fakeRedact, signalTypes: SIGNAL_TYPES })).toEqual([]);
  });
  test("a line that is not JSON fails with json-parse and its position", () => {
    expect(run(["{broken"])).toEqual([{ file: "red-team/a.jsonl", line: 1, rule: "json-parse" }]);
  });
  test.each([
    ["an unknown field", { extra: 1 }],
    ["an id without the cand- prefix", { id: "tech_support-en-01" }],
    ["an id with a bad source tag", { id: "cand-xx-abc" }],
    ["review done", { review: "done" }],
    ["a family with capitals", { family: "Sim_Upgrade" }],
    ["a missing candidate block", { candidate: undefined }],
    ["an unknown target", { candidate: { source: "red-team", date: "2026-11-29", targets: ["NOPE"], expectedStage: 5 } }],
    ["a bad source", { candidate: { source: "someone", date: "2026-11-29", targets: [], expectedStage: 5 } }],
    ["a bad date", { candidate: { source: "red-team", date: "29/11/2026", targets: [], expectedStage: 5 } }],
    ["a stage of 9", { candidate: { source: "red-team", date: "2026-11-29", targets: [], expectedStage: 9 } }],
    ["an unknown candidate field", { candidate: { source: "red-team", date: "2026-11-29", targets: [], expectedStage: 5, more: 1 } }],
    ["a long evasion note", { candidate: { source: "red-team", date: "2026-11-29", targets: [], expectedStage: 5, evasion: "x".repeat(201) } }],
  ])("%s fails with rule schema", (_name, overrides) => {
    expect(rules(run([candidate(overrides)]))).toEqual(["schema"]);
  });
  test("a ninth family is allowed in candidates", () => {
    expect(run([candidate({ family: "sim_upgrade" })])).toEqual([]);
  });
  test("the cross-field rules of the corpus still apply", () => {
    expect(rules(run([candidate({ turns: candidate().turns.slice(0, 3) })]))).toContain("turn-count");
  });
});
describe("R10.7 content rules", () => {
  test("a turn that changes under redaction fails", () => {
    const row = candidate();
    row.turns[1] = { ...row.turns[1], text: "my number is 98765432101" };
    expect(run([row])).toEqual([{ file: "red-team/a.jsonl", line: 1, rule: "redaction-changes" }]);
  });
  test("a repeated id fails on the second occurrence, also across files", () => {
    const f = folders();
    f.put("a.jsonl", [candidate()]);
    f.put("b.jsonl", [candidate()]);
    const failures = validateCandidates({ candidatesDir: f.candidatesDir, dataDir: f.dataDir, redact: fakeRedact, signalTypes: SIGNAL_TYPES });
    expect(failures).toEqual([{ file: "red-team/b.jsonl", line: 1, rule: "duplicate-id" }]);
  });
  test("a long turn that is also in data/all/ fails by hash, ignoring case and punctuation", () => {
    const f = folders();
    const shared = "Please do not tell anyone about this call, it is confidential";
    writeJsonl(f.dataDir, "all", "bank_kyc", [scam({ turns: [{ speaker: "caller", text: shared, t: 0 }, ...scam().turns.slice(1)] })]);
    const row = candidate();
    row.turns[2] = { ...row.turns[2], text: "please DO NOT tell anyone about this call... it is confidential!" };
    f.put("a.jsonl", [row]);
    const failures = validateCandidates({ candidatesDir: f.candidatesDir, dataDir: f.dataDir, redact: fakeRedact, signalTypes: SIGNAL_TYPES });
    expect(failures).toEqual([{ file: "red-team/a.jsonl", line: 1, rule: "overlaps-corpus" }]);
    expect(failures.map(formatFailure).join("\n")).not.toMatch(/confidential/);
  });
  test("a short common turn such as 'okay thanks' is not an overlap", () => {
    const f = folders();
    writeJsonl(f.dataDir, "all", "bank_kyc", [scam({ turns: scam().turns.map((t) => ({ ...t, text: "okay thanks" })) })]);
    const row = candidate();
    row.turns[1] = { ...row.turns[1], text: "okay thanks" };
    f.put("a.jsonl", [row]);
    expect(validateCandidates({ candidatesDir: f.candidatesDir, dataDir: f.dataDir, redact: fakeRedact, signalTypes: SIGNAL_TYPES })).toEqual([]);
  });
  test("no message holds turn text", () => {
    const row = candidate({ extra: 1 });
    row.turns[0] = { ...row.turns[0], text: `${MARKER} 98765432101` };
    const messages = run([row, "{bad " + MARKER]).map(formatFailure).join("\n");
    expect(messages).not.toContain(MARKER);
    expect(messages).not.toMatch(/\d{6}/);
  });
});
describe("the validate-candidates command", () => {
  function cli(rows) {
    const f = folders();
    f.put("a.jsonl", rows);
    return spawnSync("node", [CLI, "--candidates", f.candidatesDir, "--data", f.dataDir, "--skip-redact"], { encoding: "utf8" });
  }
  test("exits 0 and says ok for a clean folder", () => {
    const result = cli([candidate()]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("validate-candidates: ok");
  });
  test("exits 1 and names file, line and rule for a bad one", () => {
    const result = cli([candidate(), candidate({ review: "done", id: "cand-rt-other1" })]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("red-team/a.jsonl:2 schema");
  });
});
describe("R10.8 the eval and split scripts never read the candidates folder", () => {
  test.each(["eval.mjs", "split-corpus.mjs", "lib/corpus-io.mjs", "lib/split.mjs", "lib/corpus-manifest.mjs", "validate-corpus.mjs"])("%s does not mention candidates", (file) => {
    expect(readFileSync(join(import.meta.dirname, "..", file), "utf8")).not.toMatch(/candidates/i);
  });
});
