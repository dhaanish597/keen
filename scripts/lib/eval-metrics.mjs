// Simulation and metrics for the evaluator (Requirements 12.1, 12.2). Pure: the engine is
// passed in, nothing here reads files or the clock.
import { createHash } from "node:crypto";
import { BENIGN_KINDS, FAMILIES, LANGS } from "./corpus-schema.mjs";

export const WINDOW_TURNS = 6;
const MS_PER_SECOND = 1000;
const WARN_STAGE = 4;
const SESSION_ID_LENGTH = 16;

/** The last WINDOW_TURNS turns up to and including `index`, as engine utterances. */
export function buildWindow(script, index) {
  const from = Math.max(0, index - WINDOW_TURNS + 1);
  return script.turns.slice(from, index + 1).map((turn, i) => ({
    id: `t${from + i}`,
    t: turn.t,
    text: turn.text,
  }));
}

function sessionIdOf(script) {
  return createHash("sha256").update(script.id).digest("hex").slice(0, SESSION_ID_LENGTH);
}

/**
 * Replays a script turn by turn through `engine.step`, with no model candidates.
 * Returns one row per turn: { turn, stage, risk, events: ["cut_in", ...] }.
 */
export function simulateScript(script, engine) {
  let state = engine.initialState(sessionIdOf(script));
  return script.turns.map((turn, index) => {
    const input = {
      now: Math.round(turn.t * MS_PER_SECOND),
      lang: script.lang,
      window: buildWindow(script, index),
      candidates: [],
    };
    const result = engine.step(state, input);
    state = result.state;
    return {
      turn: index,
      stage: result.verdict.stage,
      risk: result.verdict.risk,
      events: result.events.map((event) => event.type),
    };
  });
}

function firstTurn(rows, test) {
  return rows.find(test)?.turn ?? null;
}

/** Scores one simulated script. Scam: warned and lead. Benign: false keen and false cut-in. */
export function scoreScript(script, rows) {
  const firstStage4 = firstTurn(rows, (row) => row.stage >= WARN_STAGE);
  const cutIn = firstTurn(rows, (row) => row.events.includes("cut_in"));
  const keen = firstTurn(rows, (row) => row.events.includes("keen"));
  const isScam = script.label === "scam";
  const money = script.money_turn;
  const warned = isScam && firstStage4 !== null && money !== null && firstStage4 <= money;
  const lead = isScam && cutIn !== null && money !== null && cutIn <= money ? money - cutIn : null;
  return {
    id: script.id,
    family: script.family,
    lang: script.lang,
    label: script.label,
    benign_kind: script.benign_kind ?? null,
    review: script.review,
    moneyTurn: money,
    firstStage4,
    cutInTurn: cutIn,
    keenTurn: keen,
    maxStage: rows.reduce((max, row) => Math.max(max, row.stage), 0),
    maxRisk: rows.reduce((max, row) => Math.max(max, row.risk), 0),
    warned,
    lead,
    falseKeen: !isScam && keen !== null,
    falseCutIn: !isScam && cutIn !== null,
  };
}

/** Median of numbers; the mean of the two middle values for an even count; null if empty. */
export function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function ratio(count, total) {
  return total === 0 ? null : count / total;
}

/** The three metrics for one group of scores. Denominator 0 gives null. */
export function groupMetrics(scores) {
  const scams = scores.filter((s) => s.label === "scam");
  const benigns = scores.filter((s) => s.label === "benign");
  const warned = scams.filter((s) => s.warned).length;
  const leads = scams.filter((s) => s.lead !== null).map((s) => s.lead);
  const falseKeen = benigns.filter((s) => s.falseKeen).length;
  const falseCutIn = benigns.filter((s) => s.falseCutIn).length;
  return {
    scam: { n: scams.length, warned, recall: ratio(warned, scams.length) },
    benign: {
      n: benigns.length,
      falseKeen,
      falseKeenRate: ratio(falseKeen, benigns.length),
      falseCutIn,
      falseCutInRate: ratio(falseCutIn, benigns.length),
    },
    lead: { n: leads.length, median: median(leads) },
  };
}

function groupBy(scores, keys, pick) {
  return Object.fromEntries(keys.map((key) => [key, groupMetrics(scores.filter((s) => pick(s) === key))]));
}

/** Overall metrics plus groups by language, family and benign kind. */
export function aggregate(scores) {
  return {
    overall: groupMetrics(scores),
    byLang: groupBy(scores, LANGS, (s) => s.lang),
    byFamily: groupBy(scores, [...FAMILIES, "benign"], (s) => s.family),
    byBenignKind: groupBy(scores, BENIGN_KINDS, (s) => s.benign_kind),
    reviewPending: scores.filter((s) => s.review === "pending").length,
  };
}
