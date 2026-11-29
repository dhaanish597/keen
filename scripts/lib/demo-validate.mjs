// validate-demo (replay-graveyard 1.2, 1.3). Pure over a demo file, the corpus `all` folder, the
// lexicon and prompt folders and an engine passed in. A failure is `{ file, line?, rule, detail? }`
// and never holds turn text: ids, turn numbers and numbers only.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ScriptSchema, checkScript, describeIssues } from "./corpus-schema.mjs";
import { readSplit, sha256 } from "./corpus-io.mjs";
import { simulateScript } from "./eval-metrics.mjs";

export const DEMO_FILE = "demo/demo.jsonl";
const CITED_DEMO_ID = /demo-[a-z_]+(?:-[a-z_]+)?-(?:en|hi|ta)-\d{2}/g;

/** Folds case, Unicode form, punctuation and spacing, so a reworded copy still matches. */
export function normaliseTurn(text) {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

function parseLine(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function readDemoLines(demoFile) {
  if (!existsSync(demoFile)) return null;
  const lines = readFileSync(demoFile, "utf8").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines.map((raw, i) => ({ line: i + 1, value: parseLine(raw) }));
}

const fail = (line, rule, detail) => ({ file: DEMO_FILE, ...(line === undefined ? {} : { line }), rule, ...(detail === undefined ? {} : { detail }) });

/** The SCHEMA.md view of a demo script: no `demo` block and the `demo-` prefix removed from the id. */
function corpusView(script) {
  const { demo: _demo, ...rest } = script;
  return { ...rest, id: script.id.replace(/^demo-/, "") };
}

function corpusRules(line, script, redact) {
  const parsed = ScriptSchema.safeParse(corpusView(script));
  if (!parsed.success) return [fail(line, "schema", describeIssues(parsed.error).join("; "))];
  return checkScript(parsed.data, redact).map((rule) => fail(line, rule));
}

function lengthRules(line, script, engine) {
  const callerTurns = script.turns.filter((turn) => turn.speaker === "caller").length;
  const found = [];
  if (callerTurns > engine.DEMO_LIMITS.maxCallerTurns) found.push(fail(line, "caller-turns", `${callerTurns} caller turns`));
  const seconds = engine.estimateRunS(script, 2);
  if (seconds > engine.DEMO_LIMITS.maxRunS2x) found.push(fail(line, "run-too-long", `${Math.round(seconds)} s at 2x`));
  return found;
}

function observed(rows) {
  return {
    maxStage: rows.reduce((max, row) => Math.max(max, row.stage), 0),
    cutIn: rows.some((row) => row.events.includes("cut_in")),
    keen: rows.some((row) => row.events.includes("keen")),
  };
}

function expectationRules(line, script, engine) {
  const got = observed(simulateScript(script, engine));
  const want = script.demo.expected;
  const found = [];
  if (got.maxStage !== want.maxStage) found.push(fail(line, "missed-expectation", `maxStage ${got.maxStage}, expected ${want.maxStage}`));
  if (got.cutIn !== want.cutIn) found.push(fail(line, "missed-expectation", `cutIn ${got.cutIn}, expected ${want.cutIn}`));
  if (got.keen !== want.keen) found.push(fail(line, "missed-expectation", `keen ${got.keen}, expected ${want.keen}`));
  return found;
}

function lineRules({ line, value }, { engine, redact }) {
  if (value === undefined) return { found: [fail(line, "json-parse")], script: null };
  const parsed = engine.DemoScriptSchema.safeParse(value);
  if (!parsed.success) return { found: [fail(line, "schema", describeIssues(parsed.error).join("; "))], script: null };
  const script = parsed.data;
  const found = [...corpusRules(line, script, redact), ...lengthRules(line, script, engine), ...expectationRules(line, script, engine)];
  return { found, script };
}

function duplicateIds(scripts) {
  const seen = new Set();
  return scripts.flatMap(({ line, script }) => {
    const dup = seen.has(script.id);
    seen.add(script.id);
    return dup ? [fail(line, "duplicate-id")] : [];
  });
}

function corpusIndex(allDir) {
  const entries = readSplit(allDir, "all");
  const ids = new Set();
  const hashes = new Set();
  for (const { value } of entries) {
    if (typeof value?.id === "string") ids.add(value.id);
    for (const turn of Array.isArray(value?.turns) ? value.turns : []) {
      if (typeof turn?.text === "string") hashes.add(sha256(normaliseTurn(turn.text)));
    }
  }
  return { ids, hashes };
}

function overlapRules(scripts, allDir) {
  const corpus = corpusIndex(allDir);
  if (corpus.ids.size === 0) return [fail(undefined, "all-empty", "data/all holds no scripts")];
  return scripts.flatMap(({ line, script }) => {
    const found = corpus.ids.has(script.id) ? [fail(line, "overlap-id")] : [];
    script.turns.forEach((turn, i) => {
      if (corpus.hashes.has(sha256(normaliseTurn(turn.text)))) found.push(fail(line, "overlap-text", `turn ${i}`));
    });
    return found;
  });
}

function countRules(n, count) {
  if (count === undefined || (n >= count.min && n <= count.max)) return [];
  return [fail(undefined, "script-count", `${n} scripts, expected ${count.min} to ${count.max}`)];
}

function citationRules(dir, extension, label) {
  if (dir === undefined || !existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(extension))
    .sort()
    .flatMap((name) => {
      const text = readFileSync(join(dir, name), "utf8");
      return [...new Set(text.match(CITED_DEMO_ID) ?? [])].map((id) => ({ file: `${label}/${name}`, rule: "cites-demo", detail: id }));
    });
}

/**
 * `count` ({ min, max }) bounds the number of scripts; the CLI passes 3 and 4 (requirement 1.1).
 * @param {{ demoFile: string, allDir: string, lexiconDir?: string, promptsDir?: string,
 *   engine: object, redact: (text: string) => string, count?: { min: number, max: number } }} options
 * @returns {{ file: string, line?: number, rule: string, detail?: string }[]}
 */
export function validateDemo({ demoFile, allDir, lexiconDir, promptsDir, engine, redact, count }) {
  const lines = readDemoLines(demoFile);
  if (lines === null) return [fail(undefined, "demo-missing")];
  const results = lines.map((entry) => ({ line: entry.line, ...lineRules(entry, { engine, redact }) }));
  const scripts = results.filter((r) => r.script !== null).map((r) => ({ line: r.line, script: r.script }));
  return [
    ...countRules(results.length, count),
    ...results.flatMap((r) => r.found),
    ...duplicateIds(scripts),
    ...overlapRules(scripts, allDir),
    ...citationRules(lexiconDir, ".json", "lexicon"),
    ...citationRules(promptsDir, ".md", "prompts"),
  ];
}
