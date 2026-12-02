// The station's brain, with no React and no browser globals: it takes finals in and wires the
// on-device pipeline (mask, local step, hold-back, window), the analyze scheduler, the room and
// `stationStep` together. The browser adapters (speech, sound, recogniser) arrive as `effects`.
import { initialState, type Lang, type SessionState, type StepResult, type Utterance } from "@keen/engine";
import { maskSecretWord } from "../private/mask.ts";
import type { EngineTrace } from "../replay/trace.ts";
import type { ClientEvent } from "../switchboard/client.ts";
import { analyze, outcomeOf, type AnalyzeResult } from "./analyze/client.ts";
import { EMPTY_LOG, logText, logVerdict, summarise, type CallLog } from "./call-log.ts";
import { INITIAL_SCHED, onRelease, onResult, onTick, type AnalyzeOutcome, type SchedState } from "./analyze/scheduler.ts";
import { clearSnapshot, loadSnapshot, saveSnapshot } from "./core/persist.ts";
import { INITIAL_STATION, stationStep, type LineSource, type SpeechJob, type StationEffect, type StationEvent, type StationState } from "./core/station-step.ts";
import type { Heard, SessionPort } from "./station-controller.ts";
import { candidateStep, localStep } from "./pipeline/engine-bridge.ts";
import { DIGIT_GUARD, EMPTY_HOLD, holdOnFinal, holdOnTimer, secretGuard, type Guard, type HoldOut, type HoldState, type Raw } from "./pipeline/holdback.ts";
import { pushReleased } from "./pipeline/window.ts";
import type { ServerMessage } from "@keen/engine/switchboard";
import type { RoomOpened } from "./room.ts";
import { alertFor, stationEventsFor, utteranceMessage, verdictMessage } from "./room-sync.ts";
import { EMPTY_ALERTS, addAlert, dueAlerts, removeAlert, retireDelivered, type AlertQueue } from "./alert-queue.ts";
import type { CallEnd, RuntimeDeps, SecretState, StationEffects, StationRuntime, StationView } from "./runtime-types.ts";
export type { CallEnd, RuntimeDeps, SecretState, StationEffects, StationRuntime, StationView };
/** Finals kept while the secret word is not known. The oldest are dropped (and never sent) past this. */
const MAX_WITHHELD = 40;
type Withheld = Heard & Readonly<{ id: string }>;

const EMPTY_VIEW: StationView = { station: INITIAL_STATION, transcript: [], sessionOpen: false, announce: null, secretUnreadable: false };
function analyzeTrace(at: number, ids: readonly string[], outcome: AnalyzeOutcome, result: AnalyzeResult): EngineTrace {
  if (result.kind !== "ok") return { kind: "analyze", at, ids, result: outcome, provider: null, model: null, latencyMs: null, degraded: null };
  const { provider, model, latencyMs, degraded } = result.response;
  return { kind: "analyze", at, ids, result: outcome, provider, model, latencyMs, degraded };
}
const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

class Runtime implements StationRuntime {
  readonly port: SessionPort;
  private readonly deps: RuntimeDeps;
  private readonly listeners = new Set<() => void>();
  private engine: SessionState;
  private local: readonly Utterance[] = [];
  private hold: HoldState = EMPTY_HOLD;
  private released: readonly Utterance[] = [];
  private sched: SchedState = INITIAL_SCHED;
  private station: StationState = INITIAL_STATION;
  private session: RoomOpened | null = null;
  private secret: SecretState;
  private withheld: readonly Withheld[] = [];
  private seq = 0;
  private generation = 0;
  private lastVerdict = "";
  private alerts: AlertQueue = EMPTY_ALERTS;
  private announce: string | null = null;
  private view: StationView = EMPTY_VIEW;
  private log: CallLog = EMPTY_LOG;

  constructor(deps: RuntimeDeps) {
    this.deps = deps;
    this.secret = deps.secret ?? { kind: "none" };
    this.engine = initialState(deps.newId());
    this.port = { open: (lang) => this.open(lang), end: () => deps.room.close() };
    deps.room.subscribe((event) => this.onRoomEvent(event));
    const restored = deps.sessionStorage ? loadSnapshot(deps.sessionStorage) : null;
    if (restored !== null) this.dispatch({ kind: "restore", snapshot: restored });
  }

  getView = (): StationView => this.view;
  setSecretWord = (word: string | null): void => this.setSecret(word === null ? { kind: "none" } : { kind: "ready", spellings: [word] });
  /** Until the word is known no text is released. When it is, the finals held meanwhile are masked and go through the normal path. */
  setSecret = (state: SecretState): void => {
    this.secret = state;
    const pending = this.holding() ? [] : this.withheld;
    if (pending.length > 0) this.withheld = [];
    pending.forEach((item) => this.accept(item, item.id));
    this.refresh();
  };
  private holding = (): boolean => this.secret.kind === "loading" || this.secret.kind === "unreadable";
  private spellings = (): readonly string[] => (this.secret.kind === "ready" ? this.secret.spellings : []);
  private guard = (): Guard => (this.spellings().length === 0 ? DIGIT_GUARD : secretGuard(this.spellings()));
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  dispatch = (event: StationEvent): void => {
    const out = stationStep(this.station, event, this.deps.now());
    this.station = out.state;
    out.effects.forEach((effect) => this.run(effect));
    this.refresh();
  };

  private refresh(): void {
    const recent = this.released.slice(-3).map((item) => item.text);
    const transcript = sameList(recent, this.view.transcript) ? this.view.transcript : recent;
    const next: StationView = { station: this.station, transcript, sessionOpen: this.session !== null, announce: this.announce, secretUnreadable: this.secret.kind === "unreadable" };
    const v = this.view;
    if (next.station === v.station && next.transcript === v.transcript && next.sessionOpen === v.sessionOpen && next.announce === v.announce && next.secretUnreadable === v.secretUnreadable) return;
    this.view = next;
    this.listeners.forEach((listener) => listener());
  }

  private run(effect: StationEffect): void {
    const { effects, room, sessionStorage } = this.deps;
    if (effect.kind === "speak") this.speak(effect.job);
    else if (effect.kind === "pause_recognition") effects.pauseRecognition();
    else if (effect.kind === "resume_recognition") effects.resumeRecognition();
    else if (effect.kind === "send_ack") room.ack(effect.ref);
    else if (effect.kind === "persist" && sessionStorage) saveSnapshot(sessionStorage, effect.snapshot);
    else if (effect.kind === "clear_persist" && sessionStorage) clearSnapshot(sessionStorage);
    else if (effect.kind === "announce") this.announce = effect.key;
  }

  private speak(job: SpeechJob): void {
    const generation = this.generation;
    const done = (source?: LineSource | void): void => {
      if (generation !== this.generation) return;
      this.dispatch(source ? { kind: "speech_done", source } : { kind: "speech_done" });
    };
    void this.deps.effects.speak(job).then(done, () => done());
  }

  private async open(lang: Lang): Promise<boolean> {
    const opened = await this.deps.room.open(lang);
    if (opened === null) {
      // A call that stays on this device is still a new call: a snapshot of an earlier one must not silence it.
      this.dispatch({ kind: "session", sessionId: null, guardians: 0 });
      return false;
    }
    this.session = opened;
    this.sched = INITIAL_SCHED;
    this.dispatch({ kind: "session", sessionId: opened.sessionId, guardians: opened.telegramGuardians });
    return true;
  }

  private onRoomEvent(event: ClientEvent): void {
    if (event.type === "status" && event.status === "open") this.resend();
    if (event.type === "ended") return this.onEnded(event.reason);
    if (event.type === "message") this.onRoomMessage(event.message);
    const telegram = this.session?.telegramGuardians ?? 0;
    stationEventsFor(event, telegram, this.deps.room.anyReachable()).forEach(this.dispatch);
  }

  private onRoomMessage(message: ServerMessage): void {
    if (message.type === "ack") this.alerts = removeAlert(this.alerts, message.ref);
    else if (message.type === "guardian_notified" || (message.type === "snapshot" && message.notified)) this.alerts = retireDelivered(this.alerts);
  }
  /**
   * The room ended this session: nobody on it can be reached any more. The runtime forgets the session, so
   * the screen shows the offline badge, and tells its owner, who may open a new one (M2).
   */
  private onEnded(reason: "station" | "replaced" | "expired"): void {
    this.session = null;
    this.sched = INITIAL_SCHED;
    this.alerts = EMPTY_ALERTS;
    this.dispatch({ kind: "session", sessionId: null, guardians: 0 });
    this.deps.onSessionEnded?.(reason);
  }
  /** After a reconnect the room gets the latest verdict, and the alerts that are due (see alert-queue.ts). */
  private resend(): void {
    const { room, newId, now } = this.deps;
    if (this.lastVerdict !== "") room.send({ type: "verdict", id: newId(), verdict: JSON.parse(this.lastVerdict) });
    for (const [id, alert] of dueAlerts(this.alerts, now())) {
      this.alerts = addAlert(this.alerts, id, alert.message, now(), room.send(alert.message));
    }
  }

  private sendVerdict(result: StepResult): void {
    const { room, newId } = this.deps;
    const message = verdictMessage(newId(), result.verdict);
    const json = JSON.stringify(message.type === "verdict" ? message.verdict : null);
    if (json !== this.lastVerdict) {
      this.lastVerdict = json;
      room.send(message);
    }
    for (const event of result.events) {
      const alert = alertFor(newId(), event);
      if (alert === null || alert.type !== "alert") continue;
      this.alerts = addAlert(this.alerts, alert.id, alert, this.deps.now(), room.send(alert));
    }
  }

  private applyStep(result: StepResult, source: "local" | "candidates", ids: readonly string[]): void {
    this.engine = result.state;
    this.log = logVerdict(this.log, result.verdict);
    this.deps.onTrace?.({ kind: "step", at: this.deps.now(), ids, source, accepted: result.verdict.signals, verdict: result.verdict });
    this.dispatch({ kind: "verdict", verdict: result.verdict, events: result.events });
    this.sendVerdict(result);
  }

  private release(out: HoldOut): void {
    this.hold = out.state;
    for (const item of out.release) {
      if (item.text.trim() === "") continue; // masked away entirely: nothing to show or send
      this.released = pushReleased(this.released, [item]);
      this.log = logText(this.log, item.text);
      this.deps.room.send(utteranceMessage(item));
      if (this.session !== null) this.sched = onRelease(this.sched, this.deps.now());
    }
    if (out.release.length > 0) this.refresh();
  }

  private async runAnalyze(): Promise<void> {
    const { generation, session } = this;
    const { room, fetchFn, lang, now } = this.deps;
    const token = room.token();
    const sent = this.released.filter((item) => item.text !== "");
    if (session === null || token === null || sent.length === 0) {
      this.sched = onResult(this.sched, "failed", now());
      return;
    }
    const result = await analyze({ fetch: fetchFn, token }, { sessionId: session.sessionId, lang: lang(), window: [...sent] });
    if (generation !== this.generation) return;
    const outcome = outcomeOf(result);
    this.sched = onResult(this.sched, outcome, now());
    const ids = sent.map((item) => item.id);
    this.deps.onTrace?.(analyzeTrace(now(), ids, outcome, result));
    this.dispatch({ kind: "analyze", degraded: outcome !== "ok" });
    if (result.kind === "ok") this.applyStep(candidateStep(this.engine, sent, result.response.signals, now(), lang()), "candidates", ids);
  }

  onFinal(heard: Heard): void {
    this.seq += 1;
    const id = `u${this.seq}`;
    if (this.holding()) this.withhold({ ...heard, id });
    else this.accept(heard, id);
  }
  private accept(heard: Heard, id: string): void {
    const raw: Raw = { id, t: heard.at, text: maskSecretWord(heard.text, this.spellings()) };
    this.local = [...this.local, raw].slice(-6);
    this.applyStep(localStep(this.engine, this.local, this.deps.now(), this.deps.lang()), "local", this.local.map((item) => item.id));
    this.release(holdOnFinal(this.hold, raw, this.guard()));
  }
  /** The word is not known: the final stays on the device. The on-device engine still reads it, so the warning is not lost. */
  private withhold(item: Withheld): void {
    this.withheld = [...this.withheld, item].slice(-MAX_WITHHELD);
    const window: readonly Raw[] = [...this.local, ...this.withheld.map((w) => ({ id: w.id, t: w.at, text: w.text }))].slice(-6);
    const result = localStep(this.engine, window, this.deps.now(), this.deps.lang());
    this.engine = result.state;
    this.dispatch({ kind: "verdict", verdict: result.verdict, events: result.events });
    this.sendVerdict(result);
  }
  tick(): void {
    const now = this.deps.now();
    this.release(holdOnTimer(this.hold, now, this.guard()));
    const due = onTick(this.sched, now, this.deps.maxAnalyze);
    this.sched = due.state;
    if (due.send) void this.runAnalyze();
    this.dispatch({ kind: "tick" });
  }

  reset(): void {
    if (this.session !== null) {
      this.deps.beforeClear?.({ summary: summarise(this.log), token: this.session.token, lang: this.deps.lang() });
    }
    this.log = EMPTY_LOG;
    this.generation += 1;
    this.engine = initialState(this.deps.newId());
    this.local = [];
    this.withheld = [];
    this.hold = EMPTY_HOLD;
    this.released = [];
    this.sched = INITIAL_SCHED;
    this.session = null;
    this.seq = 0;
    this.lastVerdict = "";
    this.alerts = EMPTY_ALERTS;
    this.announce = null;
    this.dispatch({ kind: "end" });
  }
}

export const createStationRuntime = (deps: RuntimeDeps): StationRuntime => new Runtime(deps);
