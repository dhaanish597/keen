// The step reducer: one pure call takes a window and model candidates and returns the next
// session state, a verdict and the events that fired. Time comes only from `input.now`, there
// is no randomness and no I/O, and arguments are never mutated.
import type { SessionState, StepInput, Verdict, EngineEvent } from "./api.ts";
import { ENGINE_CONFIG, type EngineConfig } from "./config/load.ts";
import { explain } from "./explain.ts";
import { fuse, fuseAll, type Fused } from "./fusion.ts";
import { confirmSignals, groundSignals } from "./grounding.ts";
import { matchWindow } from "./matcher.ts";
import { redactWindow } from "./redaction/index.ts";
import { computeRisk } from "./risk.ts";
import { SIGNAL_TYPES, type Signal, type Stage, type Utterance } from "./signals.ts";
import { nextStage } from "./stage.ts";

export interface StepResult {
  readonly state: SessionState;
  readonly verdict: Verdict;
  readonly events: readonly EngineEvent[];
  readonly accepted: readonly Signal[];
}

const STATE_VERSION = 1;

export function initialState(sessionId: string): SessionState {
  return {
    version: STATE_VERSION,
    sessionId,
    stage: 0,
    risk: 0,
    fused: {},
    fired: { cut_in: false, taar: false, keen: false },
    updatedAt: null,
  };
}

function redactedWindow(window: StepInput["window"]): readonly Utterance[] {
  const texts = redactWindow(window.map((u) => u.text));
  return window.map((u, i) => ({ id: u.id, t: u.t, text: texts[i] ?? u.text }));
}

function acceptSignals(
  window: readonly Utterance[],
  candidates: readonly Signal[],
  config: EngineConfig,
): readonly Signal[] {
  const lexicon = matchWindow(window, config);
  const grounded = groundSignals(candidates, window);
  return [...lexicon, ...confirmSignals(grounded, lexicon, config.weights)];
}

function signalsOf(fused: Fused): readonly Signal[] {
  return SIGNAL_TYPES.flatMap((type) => {
    const signal = fused[type];
    return signal === undefined ? [] : [signal];
  });
}

interface Thresholds {
  readonly cutIn: boolean;
  readonly keen: boolean;
}

function thresholdsHold(stage: Stage, risk: number, config: EngineConfig): Thresholds {
  const { cutIn, keen } = config.weights.thresholds;
  return {
    cutIn: stage >= cutIn.stage || risk >= cutIn.risk,
    keen: stage >= keen.stage || risk >= keen.risk,
  };
}

function eventOf(type: EngineEvent["type"], state: SessionState, input: StepInput, stage: Stage, risk: number): EngineEvent {
  return { type, id: `${state.sessionId}-${type}`, at: input.now, stage, risk };
}

// Each event fires once: when its condition holds and its flag is still unset. Within one
// step the order is cut_in, taar, keen.
function newEvents(
  state: SessionState,
  input: StepInput,
  hold: Thresholds,
  stage: Stage,
  risk: number,
): readonly EngineEvent[] {
  const wanted: readonly (readonly [EngineEvent["type"], boolean])[] = [
    ["cut_in", hold.cutIn && !state.fired.cut_in],
    ["taar", hold.cutIn && !state.fired.taar],
    ["keen", hold.keen && !state.fired.keen],
  ];
  return wanted.filter(([, fires]) => fires).map(([type]) => eventOf(type, state, input, stage, risk));
}

export function step(
  state: SessionState,
  input: StepInput,
  config: EngineConfig = ENGINE_CONFIG,
): StepResult {
  const window = redactedWindow(input.window);
  const accepted = acceptSignals(window, input.candidates, config);
  const fused = fuse(state.fused, fuseAll(accepted));
  const stage = nextStage(state.stage, fused);
  const risk = computeRisk(fused, config.weights);
  const hold = thresholdsHold(stage, risk, config);
  const events = newEvents(state, input, hold, stage, risk);
  const fired = {
    cut_in: state.fired.cut_in || events.some((e) => e.type === "cut_in"),
    taar: state.fired.taar || events.some((e) => e.type === "taar"),
    keen: state.fired.keen || events.some((e) => e.type === "keen"),
  };
  const verdict: Verdict = {
    stage,
    risk,
    cutIn: hold.cutIn,
    keen: hold.keen,
    explanation: [...explain(fused, config.weights)],
    signals: [...signalsOf(fused)],
  };
  const next: SessionState = { ...state, stage, risk, fused, fired, updatedAt: input.now };
  return { state: next, verdict, events, accepted };
}
