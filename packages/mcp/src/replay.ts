// Replays lines through the engine, one `step` per line, the same way the evaluator
// (scripts/lib/eval-metrics.mjs `simulateScript`) replays a corpus script: no model
// candidates, the last 6 lines as the window, a fixed session id and a clock that is the
// line index. Equal lines therefore always give equal results. Pure.
import { initialState, redactWindow, step } from "@keen/engine";
import type { Lang, Stage, Verdict } from "@keen/engine";
import { LIMITS } from "./limits.ts";
export type InLine = string | Readonly<{ speaker?: "caller" | "user" | undefined; text: string }>;
export const REPLAY = {
  ...LIMITS,
  windowLines: 6,
  stepMs: 1_000,
  sessionId: "mcp0000000000000",
} as const;
export interface TraceRow {
  readonly line: number;
  readonly stage: Stage;
  readonly risk: number;
  readonly events: readonly string[];
}
export interface ReplayResult {
  readonly redacted: readonly string[];
  readonly trace: readonly TraceRow[];
  readonly verdict: Verdict;
}
export function lineText(line: InLine): string {
  return typeof line === "string" ? line : line.text;
}
function lineId(index: number): string {
  return `u${String(index + 1).padStart(3, "0")}`;
}
// Lines are redacted as one window first, so a number split across lines is caught and
// nothing below ever sees unredacted text. `lines` must not be empty.
export function replayLines(lines: readonly InLine[], lang: Lang): ReplayResult {
  const redacted = redactWindow(lines.map(lineText));
  let state = initialState(REPLAY.sessionId);
  const trace: TraceRow[] = [];
  let verdict: Verdict | null = null;
  redacted.forEach((_, index) => {
    const from = Math.max(0, index - REPLAY.windowLines + 1);
    const window = redacted.slice(from, index + 1).map((text, k) => ({ id: lineId(from + k), t: from + k, text }));
    const result = step(state, { now: index * REPLAY.stepMs, lang, window, candidates: [] });
    state = result.state;
    verdict = result.verdict;
    trace.push({ line: index + 1, stage: result.verdict.stage, risk: result.verdict.risk, events: result.events.map((e) => e.type) });
  });
  if (verdict === null) throw new RangeError("replayLines needs at least one line");
  return { redacted, trace, verdict };
}
