// The part of the séance that lives outside React: the switchboard client, the stores, the status
// route, the timers and the visibility event. It runs the reducer's effects. React only reads its
// snapshot (useSeance.ts), so a render never starts a socket or a timer.
import { buildWsUrl, createSwitchboardClient, type ClientEvent, type SwitchboardClient } from "../switchboard/client.ts";
import { clearPersist, loadPersist, savePersist } from "./core/persist.ts";
import { initialSeanceState, type SeanceEffect, type SeanceEvent, type SeanceState } from "./core/seance-state.ts";
import { seanceStep } from "./core/seance-step.ts";
import { stripTokenFragment, type FragmentWindow } from "./route.ts";
import { fetchSeanceStatus } from "./status-client.ts";
import { clearToken, loadToken, saveToken } from "./token-store.ts";
export type SeanceOptions = Readonly<{
  sessionId: string;
  /** From the link's fragment, or null to use the stored one. */
  token: string | null;
  onKeen?: () => void;
  WebSocketCtor?: typeof WebSocket;
  fetchFn?: typeof fetch;
  storage?: Storage;
  now?: () => number;
  win?: FragmentWindow;
}>;
export type SeanceSnapshot = Readonly<{ state: SeanceState; clock: number }>;
const TICK_MS = 1000;
const newId = (): string => crypto.randomUUID().replaceAll("-", "").slice(0, 16);
// The clock only needs to move while something on screen depends on it.
const needsClock = (s: SeanceState, now: number): boolean =>
  s.end === null && (s.conn !== "open" || s.hangup.status === "sent" || (s.hangup.lastSentAt !== null && now - s.hangup.lastSentAt < 10_500));
function mapClientEvent(e: ClientEvent): SeanceEvent | null {
  if (e.type === "message") return { kind: "server", message: e.message };
  if (e.type !== "status") return null;
  if (e.status === "open") return { kind: "conn", state: "open" };
  return e.code === undefined ? null : { kind: "conn", state: "closed", code: e.code };
}
export class SeanceController {
  private options: SeanceOptions;
  private state: SeanceState;
  private snapshot: SeanceSnapshot;
  private readonly listeners = new Set<() => void>();
  private client: SwitchboardClient | null = null;
  private token: string | null = null;
  private savedExpiry: number | null = null;
  private alive = false;
  private stopTimers: () => void = () => undefined;
  constructor(options: SeanceOptions) {
    this.options = options;
    const now = this.now();
    const stored = loadPersist(this.storage(), options.sessionId);
    this.state = seanceStep(initialSeanceState(options.sessionId, now), { kind: "restored", snapshot: stored }, now, newId).state;
    this.snapshot = { state: this.state, clock: now };
  }
  setOptions(options: SeanceOptions): void { this.options = options; }
  getSnapshot = (): SeanceSnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  pressHangup = (): void => this.dispatch({ kind: "hangup_pressed" });
  bannerRendered = (alertId: string): void => this.dispatch({ kind: "banner_rendered", alertId });
  private now(): number { return (this.options.now ?? Date.now)(); }
  private storage(): Storage { return this.options.storage ?? window.sessionStorage; }
  dispatch = (event: SeanceEvent): void => {
    const now = this.now();
    const out = seanceStep(this.state, event, now, newId);
    if (out.state !== this.state) {
      this.state = out.state;
      this.snapshot = { state: out.state, clock: now };
      this.saveTokenOnce();
      for (const listener of [...this.listeners]) listener();
    }
    for (const effect of out.effects) this.runEffect(effect);
  };
  private saveTokenOnce(): void {
    const { expiresAt, mode, end } = this.state;
    if (expiresAt === null || end !== null || this.token === null || this.savedExpiry === expiresAt) return;
    this.savedExpiry = expiresAt;
    saveToken(this.storage(), this.options.sessionId, this.token, expiresAt, mode === "demo");
  }
  private runEffect(effect: SeanceEffect): void {
    if (effect.kind === "send") this.client?.send(effect.message);
    else if (effect.kind === "persist") savePersist(this.storage(), effect.snapshot, this.state.mode === "demo");
    else if (effect.kind === "keen") this.options.onKeen?.();
    else if (effect.kind === "clear_token") this.clearAll();
    else this.checkStatus();
  }
  private clearAll(): void {
    clearToken(this.storage(), this.options.sessionId);
    clearPersist(this.storage(), this.options.sessionId);
    this.client?.close();
  }
  private checkStatus(): void {
    if (this.token === null) return;
    void fetchSeanceStatus(this.options.fetchFn ?? fetch, this.token).then((result) => {
      if (this.alive) this.dispatch({ kind: "status", result });
    });
  }
  start(): void {
    this.alive = true;
    const o = this.options;
    const token = o.token ?? loadToken(this.storage(), o.sessionId, this.now());
    if (o.token !== null) stripTokenFragment(o.win ?? window);
    if (token === null) { this.dispatch({ kind: "status", result: "unauthorized" }); return; }
    this.token = token;
    this.connect(token);
  }
  private connect(token: string): void {
    const o = this.options;
    const client = createSwitchboardClient({
      url: buildWsUrl(window.location, o.sessionId, "guardian"), token,
      ...(o.WebSocketCtor ? { WebSocketCtor: o.WebSocketCtor } : {}), newId,
    });
    this.client = client;
    const unsubscribe = client.subscribe((e) => { const event = mapClientEvent(e); if (event) this.dispatch(event); });
    const timer = setInterval(() => this.tick(), TICK_MS);
    const onVisible = (): void => this.reconnectIfNeeded(client);
    document.addEventListener("visibilitychange", onVisible);
    this.stopTimers = () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribe();
      client.close();
    };
    client.connect();
  }
  private tick(): void {
    if (this.state.end !== null) return;
    this.dispatch({ kind: "tick" });
    const now = this.now();
    if (needsClock(this.state, now) && now !== this.snapshot.clock) {
      this.snapshot = { state: this.state, clock: now };
      for (const listener of [...this.listeners]) listener();
    }
  }
  /** Back on screen with no open socket: try at once instead of waiting out the backoff (R3.3). */
  private reconnectIfNeeded(client: SwitchboardClient): void {
    if (document.visibilityState !== "visible" || this.state.end !== null || this.state.conn === "open") return;
    client.close();
    client.connect();
  }
  stop(): void {
    this.alive = false;
    this.stopTimers();
    this.stopTimers = () => undefined;
    this.client = null;
  }
}
