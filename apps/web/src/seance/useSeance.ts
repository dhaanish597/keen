// Wires the séance reducer to the outside world (seance-view design): the switchboard client, the
// token and persistence stores, the status route, timers and the visibility event. All the deciding
// is in `seanceStep`; this file runs the effects it returns.
import { useCallback, useEffect, useRef, useState } from "react";
import { buildWsUrl, createSwitchboardClient, type ClientEvent, type SwitchboardClient } from "../switchboard/client.ts";
import { hangupAvailability, type HangupAvailability } from "./core/hangup-gate.ts";
import { clearPersist, loadPersist, savePersist } from "./core/persist.ts";
import { initialSeanceState, type SeanceEffect, type SeanceEvent, type SeanceState } from "./core/seance-state.ts";
import { seanceStep } from "./core/seance-step.ts";
import { stripTokenFragment, type FragmentWindow } from "./route.ts";
import { fetchSeanceStatus } from "./status-client.ts";
import { clearToken, loadToken, saveToken } from "./token-store.ts";
export type UseSeanceOptions = Readonly<{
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
export type UseSeance = Readonly<{
  state: SeanceState;
  /** The clock the page last read, so cooldowns and "last update" re-render. */
  now: number;
  availability: HangupAvailability;
  pressHangup: () => void;
  bannerRendered: (alertId: string) => void;
}>;
const TICK_MS = 1000;
const newId = (): string => crypto.randomUUID().replaceAll("-", "").slice(0, 16);
function startState(o: UseSeanceOptions): SeanceState {
  const now = (o.now ?? Date.now)();
  const initial = initialSeanceState(o.sessionId, now);
  const stored = loadPersist(o.storage ?? window.sessionStorage, o.sessionId);
  return seanceStep(initial, { kind: "restored", snapshot: stored }, now, newId).state;
}
function mapClientEvent(e: ClientEvent): SeanceEvent | null {
  if (e.type === "message") return { kind: "server", message: e.message };
  if (e.type !== "status") return null;
  if (e.status === "open") return { kind: "conn", state: "open" };
  return e.code === undefined ? null : { kind: "conn", state: "closed", code: e.code };
}
// The clock only needs to move while something on screen depends on it.
const needsClock = (s: SeanceState, now: number): boolean =>
  s.end === null && (s.conn !== "open" || s.hangup.status === "sent" || (s.hangup.lastSentAt !== null && now - s.hangup.lastSentAt < 10_500));
export function useSeance(options: UseSeanceOptions): UseSeance {
  const optsRef = useRef(options);
  const [state, setState] = useState<SeanceState>(() => startState(options));
  const stateRef = useRef(state);
  const clientRef = useRef<SwitchboardClient | null>(null);
  const tokenRef = useRef<string | null>(null);
  const aliveRef = useRef(true);
  const [clock, setClock] = useState(() => (options.now ?? Date.now)());
  useEffect(() => { optsRef.current = options; });
  const dispatch = useCallback((event: SeanceEvent): void => {
    const o = optsRef.current;
    const now = (o.now ?? Date.now)();
    const out = seanceStep(stateRef.current, event, now, newId);
    const changed = out.state !== stateRef.current;
    stateRef.current = out.state;
    if (changed) { setState(out.state); setClock(now); }
    for (const effect of out.effects) runEffect(effect);
  }, []);
  function runEffect(effect: SeanceEffect): void {
    const o = optsRef.current;
    const storage = o.storage ?? window.sessionStorage;
    if (effect.kind === "send") clientRef.current?.send(effect.message);
    else if (effect.kind === "persist") savePersist(storage, effect.snapshot, stateRef.current.mode === "demo");
    else if (effect.kind === "keen") o.onKeen?.();
    else if (effect.kind === "clear_token") {
      clearToken(storage, o.sessionId);
      clearPersist(storage, o.sessionId);
      clientRef.current?.close();
    } else if (tokenRef.current !== null) {
      void fetchSeanceStatus(o.fetchFn ?? fetch, tokenRef.current).then((result) => {
        if (aliveRef.current) dispatch({ kind: "status", result });
      });
    }
  }
  useEffect(() => {
    aliveRef.current = true;
    const o = optsRef.current;
    const token = o.token ?? loadToken(o.storage ?? window.sessionStorage, o.sessionId, (o.now ?? Date.now)());
    if (o.token !== null) stripTokenFragment(o.win ?? window);
    if (token === null) { dispatch({ kind: "status", result: "unauthorized" }); return; }
    tokenRef.current = token;
    const client = createSwitchboardClient({
      url: buildWsUrl(window.location, o.sessionId, "guardian"), token,
      ...(o.WebSocketCtor ? { WebSocketCtor: o.WebSocketCtor } : {}), newId,
    });
    clientRef.current = client;
    const unsubscribe = client.subscribe((e) => { const event = mapClientEvent(e); if (event) dispatch(event); });
    const timer = setInterval(() => {
      if (stateRef.current.end !== null) return;
      dispatch({ kind: "tick" });
      const now = (optsRef.current.now ?? Date.now)();
      if (needsClock(stateRef.current, now)) setClock(now);
    }, TICK_MS);
    const onVisible = (): void => {
      if (document.visibilityState !== "visible" || stateRef.current.end !== null || stateRef.current.conn === "open") return;
      client.close();
      client.connect();
    };
    document.addEventListener("visibilitychange", onVisible);
    client.connect();
    return () => {
      aliveRef.current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribe();
      client.close();
      clientRef.current = null;
    };
  }, [options.sessionId, dispatch]);
  useEffect(() => {
    const { expiresAt, mode, end } = state;
    const o = optsRef.current;
    if (expiresAt !== null && end === null && tokenRef.current !== null) {
      saveToken(o.storage ?? window.sessionStorage, o.sessionId, tokenRef.current, expiresAt, mode === "demo");
    }
  }, [state]);
  const open = state.conn === "open";
  return {
    state, now: clock, availability: hangupAvailability(state.hangup, clock, open),
    pressHangup: useCallback(() => dispatch({ kind: "hangup_pressed" }), [dispatch]),
    bannerRendered: useCallback((alertId: string) => dispatch({ kind: "banner_rendered", alertId }), [dispatch]),
  };
}
