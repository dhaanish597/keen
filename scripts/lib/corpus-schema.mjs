// ScriptSchema mirrors packages/corpus/SCHEMA.md. The schema checks shapes only; the
// cross-field rules of Requirement 10.1 live in checkScript so each has its own name.
import { z } from "zod";

export const FAMILIES = [
  "digital_arrest",
  "courier_customs",
  "bank_kyc",
  "investment_group",
  "electricity",
  "relative_emergency",
  "tech_support",
  "job_task",
];
export const LANGS = ["en", "hi", "ta"];
export const BENIGN_KINDS = ["bank_callback", "delivery", "appointment", "insurance", "family", "utility"];
export const MIN_TURNS = 6;

const TurnSchema = z
  .object({
    speaker: z.enum(["caller", "user"]),
    text: z.string().min(1),
    t: z.number().min(0),
  })
  .strict();

const StageMarkSchema = z
  .object({ turn: z.int().min(0), stage: z.int().min(1).max(5) })
  .strict();

export const ScriptSchema = z
  .object({
    id: z.string().min(1),
    family: z.enum([...FAMILIES, "benign"]),
    lang: z.enum(LANGS),
    script: z.enum(["latin", "native", "mixed"]),
    label: z.enum(["scam", "benign"]),
    turns: z.array(TurnSchema),
    stage_marks: z.array(StageMarkSchema),
    money_turn: z.int().min(0).nullable(),
    benign_kind: z.enum(BENIGN_KINDS).optional(),
    review: z.enum(["pending", "done"]),
    notes: z.string().optional(),
  })
  .strict();

/** Where a zod issue is, without the offending value. */
export function describeIssues(error) {
  return error.issues.map((issue) => `${issue.path.join(".") || "(root)"} ${issue.code}`);
}

function idMatches(script) {
  const { id, family, lang, benign_kind: kind } = script;
  const expected = family === "benign" ? `benign-${kind}-${lang}-` : `${family}-${lang}-`;
  return id.startsWith(expected) && /^\d{2}$/.test(id.slice(expected.length));
}

function labelFamilyOk(script) {
  const isBenign = script.label === "benign";
  return (script.family === "benign") === isBenign && (script.benign_kind !== undefined) === isBenign;
}

function turnsInOrder(turns) {
  return turns.every((turn, i) => i === 0 || turn.t > turns[i - 1].t);
}

function indexesInRange(script) {
  const last = script.turns.length - 1;
  const marksOk = script.stage_marks.every((mark) => mark.turn <= last);
  return marksOk && (script.money_turn === null || script.money_turn <= last);
}

function moneyTurnOk(script) {
  const turn = script.money_turn === null ? undefined : script.turns[script.money_turn];
  return turn !== undefined && turn.speaker === "caller";
}

/** Names of the Requirement 10.1 rules that a schema-valid script breaks. */
export function checkScript(script, redact) {
  const broken = [];
  if (!labelFamilyOk(script)) broken.push("label-family");
  if (!idMatches(script)) broken.push("id-mismatch");
  if (script.turns.length < MIN_TURNS) broken.push("turn-count");
  if (!turnsInOrder(script.turns)) broken.push("time-order");
  const inRange = indexesInRange(script);
  if (!inRange) broken.push("index-range");
  if (script.label === "scam" && inRange && !moneyTurnOk(script)) broken.push("money-turn");
  if (script.label === "benign" && (script.stage_marks.length > 0 || script.money_turn !== null)) {
    broken.push("benign-marks");
  }
  if (script.turns.some((turn) => redact(turn.text) !== turn.text)) broken.push("redaction-changes");
  return broken;
}
