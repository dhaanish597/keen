// A scripted call with the recogniser's interface (replay-graveyard 3.3). The station starts it like a
// microphone; the page plays, pauses and ends it. Each turn is shown, spoken (caller turns) and then
// handed to the station as a final, so it passes the same hold-back, redaction, `step`, analyze
// scheduler and room as a final heard through the speaker. The station's own speech pauses it the way
// it pauses the microphone.
import type { DemoScript, Speed } from "@keen/engine";
import type { Recognizer, RecognizerEvent } from "../station/speech/recognizer.ts";
import type { CallerVoice } from "./caller-voice.ts";
import { initialTimeline, timelineStep, type TimelineEvent, type TimelineState } from "./timeline.ts";

export const TICK_MS = 100;

export type ShownTurn = Readonly<{ index: number; speaker: "caller" | "user"; text: string }>;

export type ScriptedSource = Recognizer &
  Readonly<{
    play(): void;
    pausePlayback(): void;
    setSpeed(speed: Speed): void;
    end(): void;
    /** An outside reason to hold the call: the station's hang-up prompt or keen card is open. */
    block(on: boolean): void;
    onTurn(listener: (turn: ShownTurn) => void): () => void;
    getState(): TimelineState;
    subscribe(listener: () => void): () => void;
  }>;

export type ScriptedSourceDeps = Readonly<{
  script: DemoScript;
  voice: CallerVoice;
  /** Wall clock in ms: the same clock the station's hold-back reads. */
  now: () => number;
  onEvent: (event: RecognizerEvent) => void;
  every: (ms: number, fn: () => void) => () => void;
}>;

const visible = (s: TimelineState): string => [s.playing, s.ended, s.next, s.speaking, s.blocked, s.speed].join();

class Source implements ScriptedSource {
  private readonly d: ScriptedSourceDeps;
  private state: TimelineState;
  private stopTimer: (() => void) | null = null;
  private recognizerPaused = false;
  private outsideBlock = false;
  private run = 0;
  private readonly turnListeners = new Set<(turn: ShownTurn) => void>();
  private readonly listeners = new Set<() => void>();
  constructor(deps: ScriptedSourceDeps) {
    this.d = deps;
    this.state = initialTimeline(deps.script.turns);
  }
  start(): void {
    if (this.stopTimer !== null) return;
    this.stopTimer = this.d.every(TICK_MS, () => this.dispatch({ kind: "tick", wall: this.d.now() }));
  }
  stop(): void {
    this.run += 1;
    this.stopTimer?.();
    this.stopTimer = null;
    this.d.voice.cancel();
  }
  pause(): void {
    this.setBlocked(true, false);
  }
  resume(): void {
    this.setBlocked(false, false);
  }
  block(on: boolean): void {
    this.setBlocked(on, true);
  }
  play = (): void => this.dispatch({ kind: "play", wall: this.d.now() });
  pausePlayback = (): void => this.dispatch({ kind: "pause", wall: this.d.now() });
  setSpeed = (speed: Speed): void => this.dispatch({ kind: "speed", speed });
  end(): void {
    this.dispatch({ kind: "end", wall: this.d.now() });
    this.d.voice.cancel();
  }
  getState = (): TimelineState => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  onTurn = (listener: (turn: ShownTurn) => void): (() => void) => {
    this.turnListeners.add(listener);
    return () => void this.turnListeners.delete(listener);
  };
  private setBlocked(on: boolean, outside: boolean): void {
    if (outside) this.outsideBlock = on;
    else this.recognizerPaused = on;
    this.dispatch({ kind: "block", on: this.recognizerPaused || this.outsideBlock, wall: this.d.now() });
  }
  private dispatch(event: TimelineEvent): void {
    const before = this.state;
    const out = timelineStep(before, event);
    this.state = out.state;
    if (out.emit !== null) void this.playTurn(out.emit);
    if (visible(before) !== visible(this.state)) [...this.listeners].forEach((listener) => listener());
  }
  private async playTurn(index: number): Promise<void> {
    const turn = this.d.script.turns[index];
    if (turn === undefined) return;
    const run = this.run;
    this.turnListeners.forEach((listener) => listener({ index, speaker: turn.speaker, text: turn.text }));
    await this.d.voice.speak({ text: turn.text, lang: this.d.script.lang, speed: this.state.speed, speaker: turn.speaker });
    // `ended` here can only mean End was pressed: the last turn ends the call after its own turn_done.
    if (run !== this.run || this.state.ended) return;
    this.d.onEvent({ type: "final", text: turn.text, confidence: 1, at: this.d.now() });
    this.dispatch({ kind: "turn_done", wall: this.d.now() });
  }
}

export const createScriptedSource = (deps: ScriptedSourceDeps): ScriptedSource => new Source(deps);
