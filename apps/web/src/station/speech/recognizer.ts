import { FATAL_RECOGNITION_ERRORS, RECOGNIZER_TIMING } from "../config.ts";
import { isDuplicateFinal, rememberFinal, type RecentFinal } from "./dedupe.ts";
import { startsNewUtterance, type PendingInterim, type ResultSlot } from "./pending-interim.ts";

export type RecognizerState = "stopped" | "listening" | "paused";

export type RecognizerEvent =
  | { readonly type: "interim"; readonly text: string }
  | { readonly type: "final"; readonly text: string; readonly confidence: number; readonly at: number }
  | { readonly type: "duplicate"; readonly text: string; readonly at: number }
  | { readonly type: "error"; readonly code: string; readonly message: string; readonly at: number }
  | { readonly type: "restart"; readonly count: number; readonly at: number }
  | { readonly type: "state"; readonly state: RecognizerState; readonly at: number };

export interface RecognizerDeps {
  readonly create: () => KeenRecognition;
  readonly now: () => number;
  readonly onEvent: (event: RecognizerEvent) => void;
}

export interface Recognizer {
  start(lang: string): void;
  stop(): void;
  /** Aborts recognition while the station speaks. No-op unless listening. */
  pause(): void;
  resume(): void;
}

export function getRecognitionCtor(win: Window): KeenRecognitionConstructor | null {
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface Inner {
  rec: KeenRecognition | null;
  want: boolean;
  paused: boolean;
  running: boolean;
  skipCount: boolean;
  restarts: number;
  recent: readonly RecentFinal[];
  /** The interim of the utterance being heard, kept until a final, a reset, or the end of recognition. */
  pending: PendingInterim | null;
  lastErrorAt: number;
  timer: ReturnType<typeof setTimeout> | null;
}

interface Ctx {
  readonly s: Inner;
  readonly deps: RecognizerDeps;
}

const DEDUPE = { windowMs: RECOGNIZER_TIMING.dedupeWindowMs, keep: RECOGNIZER_TIMING.dedupeKeep } as const;

function freshInner(): Inner {
  return {
    rec: null,
    want: false,
    paused: false,
    running: false,
    skipCount: false,
    restarts: 0,
    recent: [],
    pending: null,
    lastErrorAt: Number.NEGATIVE_INFINITY,
    timer: null,
  };
}

function setState(c: Ctx, next: RecognizerState): void {
  c.deps.onEvent({ type: "state", state: next, at: c.deps.now() });
}

function clearTimer(c: Ctx): void {
  if (c.s.timer !== null) clearTimeout(c.s.timer);
  c.s.timer = null;
}

function begin(c: Ctx): void {
  const { s, deps } = c;
  if (!s.rec || s.running) return;
  try {
    s.rec.start();
    s.running = true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    deps.onEvent({ type: "error", code: "start-failed", message, at: deps.now() });
    s.want = false;
    setState(c, "stopped");
  }
}

function restartNow(c: Ctx): void {
  const { s, deps } = c;
  s.timer = null;
  if (!s.want || s.paused || s.running) return;
  if (!s.skipCount) {
    s.restarts += 1;
    deps.onEvent({ type: "restart", count: s.restarts, at: deps.now() });
  }
  s.skipCount = false;
  begin(c);
}

function scheduleRestart(c: Ctx): void {
  const recentError = c.deps.now() - c.s.lastErrorAt < RECOGNIZER_TIMING.errorMemoryMs;
  const delay = recentError ? RECOGNIZER_TIMING.afterErrorDelayMs : RECOGNIZER_TIMING.restartDelayMs;
  clearTimer(c);
  c.s.timer = setTimeout(() => restartNow(c), delay);
}

function handleFinal(c: Ctx, text: string, confidence: number): void {
  const { s, deps } = c;
  const at = deps.now();
  if (text.trim() === "") return;
  if (isDuplicateFinal(text, s.recent, at, DEDUPE)) {
    deps.onEvent({ type: "duplicate", text, at });
    return;
  }
  s.recent = rememberFinal(s.recent, text, at, DEDUPE);
  deps.onEvent({ type: "final", text: text.trim(), confidence, at });
}

/** Commits the pending interim as a final, through the same dedupe as any final, and clears the display. */
function commitPending(c: Ctx): void {
  const { pending } = c.s;
  if (pending === null) return;
  c.s.pending = null;
  handleFinal(c, pending.text, pending.confidence);
  c.deps.onEvent({ type: "interim", text: "" });
}

/** A text arrives for a result slot: a pending interim that it does not continue was never finished, so it goes first. */
function settlePending(c: Ctx, text: string, slot: ResultSlot): void {
  const { pending } = c.s;
  if (pending !== null && startsNewUtterance(pending, text, slot)) commitPending(c);
}

function handleResult(c: Ctx, event: SpeechRecognitionEvent): void {
  const size = event.results.length;
  let interim = "";
  let interimAt = -1;
  let confidence = 0;
  for (let i = event.resultIndex; i < size; i += 1) {
    const result = event.results[i];
    const alternative = result?.[0];
    if (!result || !alternative) continue;
    if (result.isFinal) {
      settlePending(c, alternative.transcript, { index: i, size });
      c.s.pending = null;
      handleFinal(c, alternative.transcript, alternative.confidence);
    } else {
      if (interimAt < 0) interimAt = i;
      interim += alternative.transcript;
      confidence = alternative.confidence;
    }
  }
  if (interim.trim() !== "") {
    settlePending(c, interim, { index: interimAt, size });
    c.s.pending = { text: interim, index: interimAt, confidence };
  }
  c.deps.onEvent({ type: "interim", text: interim });
}

function handleError(c: Ctx, code: string, message: string): void {
  const { s, deps } = c;
  commitPending(c); // also for `aborted` during a pause, which is otherwise ignored
  if (code === "aborted" && (s.paused || !s.want)) return;
  s.lastErrorAt = deps.now();
  deps.onEvent({ type: "error", code, message, at: s.lastErrorAt });
  if (FATAL_RECOGNITION_ERRORS.includes(code)) {
    s.want = false;
    clearTimer(c);
  }
}

function handleEnd(c: Ctx): void {
  commitPending(c);
  c.s.running = false;
  if (c.s.want && !c.s.paused) scheduleRestart(c);
  else if (!c.s.want) setState(c, "stopped");
}

function attach(c: Ctx, rec: KeenRecognition, lang: string): void {
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  const current = (): boolean => c.s.rec === rec;
  rec.onresult = (event) => current() && handleResult(c, event);
  rec.onerror = (event) => current() && handleError(c, event.error, event.message);
  rec.onend = () => current() && handleEnd(c);
}

function startSession(c: Ctx, lang: string): void {
  if (c.s.want) return;
  clearTimer(c);
  Object.assign(c.s, freshInner(), { want: true });
  c.s.rec = c.deps.create();
  attach(c, c.s.rec, lang);
  setState(c, "listening");
  begin(c);
}

function stopSession(c: Ctx): void {
  if (!c.s.want) return;
  commitPending(c);
  c.s.want = false;
  c.s.paused = false;
  clearTimer(c);
  if (c.s.running) c.s.rec?.stop();
  else setState(c, "stopped");
}

function pauseSession(c: Ctx): void {
  if (!c.s.want || c.s.paused) return;
  c.s.paused = true;
  clearTimer(c);
  if (c.s.running) c.s.rec?.abort();
  setState(c, "paused");
}

function resumeSession(c: Ctx): void {
  if (!c.s.want || !c.s.paused) return;
  c.s.paused = false;
  setState(c, "listening");
  if (c.s.running) c.s.skipCount = true;
  else begin(c);
}

export function createRecognizer(deps: RecognizerDeps): Recognizer {
  const c: Ctx = { s: freshInner(), deps };
  return {
    start: (lang) => startSession(c, lang),
    stop: () => stopSession(c),
    pause: () => pauseSession(c),
    resume: () => resumeSession(c),
  };
}
