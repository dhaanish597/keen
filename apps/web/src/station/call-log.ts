// What the station remembers about a call so that, when it ends, a tombstone can be built from keys
// alone (replay-graveyard 7.1). It holds stage numbers, explanation keys, signal types and the
// redacted texts the family also saw; the texts are read once to guess the family and then dropped.
import { buildCallSummary, type CallSummary, type SummaryVerdict, type Verdict } from "@keen/engine";

export type CallLog = Readonly<{ verdicts: readonly SummaryVerdict[]; texts: readonly string[] }>;

export const EMPTY_LOG: CallLog = { verdicts: [], texts: [] };

const MAX_VERDICTS = 200;
const MAX_TEXTS = 300;

const toSummaryVerdict = (verdict: Verdict): SummaryVerdict => ({
  stage: verdict.stage,
  explanation: verdict.explanation,
  signalTypes: verdict.signals.map((signal) => signal.type),
});

const sameVerdict = (a: SummaryVerdict, b: SummaryVerdict): boolean =>
  a.stage === b.stage &&
  a.explanation.join() === b.explanation.join() &&
  a.signalTypes.join() === b.signalTypes.join();

/** Keeps a verdict only when it differs from the last one, so a long call stays small. */
export function logVerdict(log: CallLog, verdict: Verdict): CallLog {
  const next = toSummaryVerdict(verdict);
  const last = log.verdicts.at(-1);
  if (last !== undefined && sameVerdict(last, next)) return log;
  return { ...log, verdicts: [...log.verdicts, next].slice(-MAX_VERDICTS) };
}

/** `text` is a redacted text, already released to the room. */
export const logText = (log: CallLog, text: string): CallLog => ({ ...log, texts: [...log.texts, text].slice(-MAX_TEXTS) });

/** The summary of the call so far, or null when the engine never produced a verdict. */
export function summarise(log: CallLog): CallSummary | null {
  if (log.verdicts.length === 0) return null;
  return buildCallSummary({ verdicts: log.verdicts, redactedTexts: log.texts });
}
