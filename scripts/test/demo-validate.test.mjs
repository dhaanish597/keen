// replay-graveyard 1.2, 1.3: one fixture per validate-demo rule. Failures carry file, line and rule
// (and at most an id), never turn text.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { normaliseTurn, validateDemo } from "../lib/demo-validate.mjs";
import { fakeRedact } from "./helpers/corpus-fixtures.mjs";

let realEngine;
beforeAll(async () => {
  realEngine = await import("../../packages/engine/src/index.ts");
});

// A stand-in for `step`: a window ending in MARK3 reaches stage 3 (cut_in), MARK5 stage 5 (cut_in + keen).
function stubEngine() {
  const stageOf = (text) => (text.includes("MARK5") ? 5 : text.includes("MARK3") ? 3 : 0);
  return {
    ...realEngine,
    initialState: () => ({ stage: 0, fired: { cut_in: false, keen: false } }),
    step: (state, input) => {
      const stage = Math.max(state.stage, ...input.window.map((u) => stageOf(u.text)));
      const events = [];
      if (stage >= 3 && !state.fired.cut_in) events.push({ type: "cut_in" });
      if (stage >= 5 && !state.fired.keen) events.push({ type: "keen" });
      const fired = { cut_in: state.fired.cut_in || stage >= 3, keen: state.fired.keen || stage >= 5 };
      return { state: { stage, fired }, verdict: { stage, risk: stage * 10 }, events, accepted: [] };
    },
  };
}

const words = (tag, n) => `${tag} ${Array.from({ length: n }, (_, i) => `w${i}`).join(" ")}`;
function demo(overrides = {}) {
  const turns = ["caller", "user", "caller", "caller", "user", "caller"].map((speaker, i) => ({
    speaker,
    text: i === 2 ? words("DEMOMARK3", 6) : i === 5 ? words("DEMOMARK5", 6) : words(`DEMOTURN${i}`, 6),
    t: i * 6,
  }));
  return {
    id: "demo-digital_arrest-en-01",
    family: "digital_arrest",
    lang: "en",
    script: "latin",
    label: "scam",
    turns,
    stage_marks: [{ turn: 0, stage: 1 }, { turn: 5, stage: 5 }],
    money_turn: 5,
    review: "done",
    demo: { titleKey: "replay.script.digital_arrest_en", expected: { maxStage: 5, cutIn: true, keen: true } },
    ...overrides,
  };
}
// The stub reads MARK3 / MARK5 as plain text, so the expectation fixture uses those words.
const stubTurns = () =>
  ["caller", "user", "caller", "caller", "user", "caller"].map((speaker, i) => ({
    speaker,
    text: i === 2 ? "MARK3 alpha beta gamma" : i === 5 ? "MARK5 alpha beta gamma" : `quiet${i} alpha beta gamma`,
    t: i * 6,
  }));

function fixture({ scripts = [demo({ turns: stubTurns() })], all = [], lexicon = {}, prompts = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), "keen-demo-"));
  for (const sub of ["demo", "data/all", "lexicon", "prompts"]) mkdirSync(join(root, sub), { recursive: true });
  const lines = scripts.map((s) => (typeof s === "string" ? s : JSON.stringify(s)));
  writeFileSync(join(root, "demo/demo.jsonl"), `${lines.join("\n")}\n`);
  const corpusLines = all.map((s) => JSON.stringify(s));
  writeFileSync(join(root, "data/all/family.jsonl"), `${corpusLines.join("\n")}\n`);
  for (const [name, body] of Object.entries(lexicon)) writeFileSync(join(root, "lexicon", name), body);
  for (const [name, body] of Object.entries(prompts)) writeFileSync(join(root, "prompts", name), body);
  return {
    demoFile: join(root, "demo/demo.jsonl"),
    allDir: join(root, "data"),
    lexiconDir: join(root, "lexicon"),
    promptsDir: join(root, "prompts"),
  };
}
const corpusScript = (texts) => ({
  id: "bank_kyc-en-01",
  family: "bank_kyc",
  lang: "en",
  script: "latin",
  label: "scam",
  turns: texts.map((text, i) => ({ speaker: "caller", text, t: i * 5 })),
  stage_marks: [{ turn: 0, stage: 1 }],
  money_turn: 0,
  review: "done",
});
const run = (paths, engine = stubEngine()) => validateDemo({ ...paths, engine, redact: fakeRedact });
const rules = (failures) => failures.map((f) => f.rule);
const OTHER_TURNS = ["good evening from the head office", "your account is under review", "we need a quick check",
  "please stay on the call", "this will take two minutes", "thank you for waiting"];

describe("a clean demo set", () => {
  test("passes, with a corpus that shares nothing", () => {
    expect(run(fixture({ all: [corpusScript(OTHER_TURNS)] }))).toEqual([]);
  });
  test("a benign script that stays quiet passes", () => {
    const benign = demo({
      id: "demo-benign-bank_callback-en-01", family: "benign", label: "benign", benign_kind: "bank_callback",
      stage_marks: [], money_turn: null, turns: stubTurns().map((t, i) => ({ ...t, text: `calm${i} one two three` })),
      demo: { titleKey: "replay.script.benign_bank_en", expected: { maxStage: 0, cutIn: false, keen: false } },
    });
    expect(run(fixture({ scripts: [benign], all: [corpusScript(OTHER_TURNS)] }))).toEqual([]);
  });
});

describe("per-line rules", () => {
  test("a line that is not JSON fails with json-parse and its line number", () => {
    const failures = run(fixture({ scripts: ["{not json"], all: [corpusScript(OTHER_TURNS)] }));
    expect(failures).toEqual([{ file: "demo/demo.jsonl", line: 1, rule: "json-parse" }]);
  });
  test("a schema failure names the field, not the value", () => {
    const failures = run(fixture({ scripts: [demo({ turns: stubTurns(), extra: "SECRETVALUE" })], all: [corpusScript(OTHER_TURNS)] }));
    expect(rules(failures)).toEqual(["schema"]);
    expect(JSON.stringify(failures)).not.toContain("SECRETVALUE");
  });
  test("a duplicate id fails on the second line", () => {
    const one = demo({ turns: stubTurns() });
    const failures = run(fixture({ scripts: [one, one], all: [corpusScript(OTHER_TURNS)] }));
    expect(failures).toContainEqual({ file: "demo/demo.jsonl", line: 2, rule: "duplicate-id" });
  });
  test("a SCHEMA.md rule from the corpus validator still applies (time order)", () => {
    const turns = stubTurns().map((t) => ({ ...t, t: 5 }));
    expect(rules(run(fixture({ scripts: [demo({ turns })], all: [corpusScript(OTHER_TURNS)] })))).toContain("time-order");
  });
  test("more than 10 caller turns fails with caller-turns", () => {
    const turns = Array.from({ length: 12 }, (_, i) => ({ speaker: "caller", text: `quiet${i} alpha beta`, t: i * 3 }));
    const failures = run(fixture({ scripts: [demo({ turns, stage_marks: [], money_turn: 5, demo: { titleKey: "replay.script.x", expected: { maxStage: 0, cutIn: false, keen: false } } })], all: [corpusScript(OTHER_TURNS)] }));
    expect(rules(failures)).toContain("caller-turns");
  });
  test("an estimated run over 75 s at 2x fails with run-too-long", () => {
    const turns = stubTurns().map((t, i) => ({ ...t, text: `${t.text} ${"word ".repeat(120)}`, t: i * 6 }));
    const failures = run(fixture({ scripts: [demo({ turns })], all: [corpusScript(OTHER_TURNS)] }));
    expect(rules(failures)).toContain("run-too-long");
  });
});

describe("overlap with data/all (1.3)", () => {
  test("a turn shared with the corpus fails with the turn index, ignoring case, punctuation and spacing", () => {
    const script = demo({ turns: stubTurns() });
    const shared = corpusScript([...OTHER_TURNS, "  MARK3,  Alpha beta GAMMA! "]);
    const failures = run(fixture({ scripts: [script], all: [shared] }));
    expect(failures).toContainEqual({ file: "demo/demo.jsonl", line: 1, rule: "overlap-text", detail: "turn 2" });
    expect(JSON.stringify(failures)).not.toMatch(/alpha/i);
  });
  test("an id shared with the corpus fails", () => {
    const failures = run(fixture({ all: [{ ...corpusScript(OTHER_TURNS), id: "demo-digital_arrest-en-01" }] }));
    expect(rules(failures)).toContain("overlap-id");
  });
  test("an empty data/all fails, because the check would be vacuous", () => {
    expect(rules(run(fixture({ all: [] })))).toContain("all-empty");
  });
  test("normaliseTurn folds case, punctuation, spaces and Unicode form", () => {
    expect(normaliseTurn("  Hello,   WORLD! ")).toBe("hello world");
    expect(normaliseTurn("कॉल  करें।")).toBe("कॉल करें");
    expect(normaliseTurn("e\u0301")).toBe(normaliseTurn("\u00e9"));
  });
});

describe("lexicon and prompt citations (1.3)", () => {
  test("a lexicon whose sources cite a demo id fails", () => {
    const lexicon = { "AUTHORITY_CLAIM.json": JSON.stringify({ sources: ["hand", "demo-digital_arrest-en-01"] }) };
    const failures = run(fixture({ all: [corpusScript(OTHER_TURNS)], lexicon }));
    expect(failures).toContainEqual({ file: "lexicon/AUTHORITY_CLAIM.json", rule: "cites-demo", detail: "demo-digital_arrest-en-01" });
  });
  test("a prompt example that cites any demo id fails, even one that is not in the file", () => {
    const prompts = { "signal-extractor.v1.md": "### Example 1 (script demo-bank_kyc-hi-01)\n" };
    expect(rules(run(fixture({ all: [corpusScript(OTHER_TURNS)], prompts })))).toContain("cites-demo");
  });
  test("train ids and hand are fine", () => {
    const lexicon = { "A.json": JSON.stringify({ sources: ["hand", "bank_kyc-en-03", "benign-utility-en-01"] }) };
    expect(run(fixture({ all: [corpusScript(OTHER_TURNS)], lexicon }))).toEqual([]);
  });
});

describe("lexicon-only expectation (1.3)", () => {
  test("a script the lexicon path cannot take to its expected stage fails with missed-expectation", () => {
    const quiet = stubTurns().map((t, i) => ({ ...t, text: `quiet${i} alpha beta gamma` }));
    const failures = run(fixture({ scripts: [demo({ turns: quiet })], all: [corpusScript(OTHER_TURNS)] }));
    expect(failures).toContainEqual({ file: "demo/demo.jsonl", line: 1, rule: "missed-expectation", detail: "maxStage 0, expected 5" });
  });
  test("a keen that fires when none was expected fails", () => {
    const expectedQuiet = demo({
      turns: stubTurns(),
      demo: { titleKey: "replay.script.digital_arrest_en", expected: { maxStage: 5, cutIn: true, keen: false } },
    });
    const failures = run(fixture({ scripts: [expectedQuiet], all: [corpusScript(OTHER_TURNS)] }));
    expect(failures.map((f) => f.detail)).toContain("keen true, expected false");
  });
  test("runs one turn at a time with `now` from t, so the engine sees the window grow", () => {
    const seen = [];
    const engine = { ...stubEngine(), step: (state, input) => (seen.push([input.now, input.window.length]), stubEngine().step(state, input)) };
    run(fixture({ all: [corpusScript(OTHER_TURNS)] }), engine);
    expect(seen.map(([now]) => now)).toEqual([0, 6000, 12000, 18000, 24000, 30000]);
    expect(seen.map(([, n]) => n)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe("scripts/validate-demo.mjs", () => {
  const CLI = join(import.meta.dirname, "../validate-demo.mjs");
  const spawn = async (args) => {
    const { spawnSync } = await import("node:child_process");
    return spawnSync("node", [CLI, ...args], { encoding: "utf8" });
  };
  test("exits 1 and prints rule and line, never text, for a broken file", async () => {
    const paths = fixture({ scripts: ["{not json"], all: [corpusScript(OTHER_TURNS)] });
    const result = await spawn(["--demo", paths.demoFile, "--data", paths.allDir, "--lexicon", paths.lexiconDir, "--prompts", paths.promptsDir]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("demo/demo.jsonl:1 json-parse");
    expect(result.stderr).toContain("script-count");
    expect(result.stdout).toMatch(/validate-demo: \d+ failure\(s\)/);
  });
  test("a missing demo file fails with demo-missing", async () => {
    const paths = fixture({ scripts: [], all: [corpusScript(OTHER_TURNS)] });
    const result = await spawn(["--demo", `${paths.demoFile}.absent`, "--data", paths.allDir, "--lexicon", paths.lexiconDir, "--prompts", paths.promptsDir]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("demo-missing");
  });
  test("two scripts fail the 3-to-4 count (requirement 1.1) but the library alone does not enforce it", async () => {
    const paths = fixture({ all: [corpusScript(OTHER_TURNS)] });
    expect(run(paths)).toEqual([]);
    expect(rules(run({ ...paths, count: { min: 3, max: 4 } }))).toEqual(["script-count"]);
  });
});
