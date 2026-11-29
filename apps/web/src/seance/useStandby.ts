// A paired browser waits for its next call: it asks each stored key whether a call is live, at most
// every 20 s and only while the page is visible (seance-view R2.1, R2.4, D24).
import { useCallback, useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { clearGuardian, listGuardians, type StoredGuardian } from "../switchboard/guardian-store.ts";
import { MAX_STATIONS_PER_BROWSER, afterPoll, nextPolls } from "./standby.ts";
import { fetchLive } from "./standby-client.ts";
export type LiveOffer = Readonly<{ stationId: string; nickname: string; sessionId: string; token: string; expiresAt: number }>;
export type UseStandby = Readonly<{
  keys: readonly StoredGuardian[]; live: readonly LiveOffer[]; unpaired: boolean;
  /** Stops watching a station after this browser unpaired itself from it. */
  forget: (stationId: string) => void;
}>;
type Options = Readonly<{ storage?: Storage; fetchFn?: typeof fetch; now?: () => number }>;
type Poller = Readonly<{
  options: MutableRefObject<Options>; keys: MutableRefObject<readonly StoredGuardian[]>;
  setKeys: Dispatch<SetStateAction<readonly StoredGuardian[]>>; setLive: Dispatch<SetStateAction<readonly LiveOffer[]>>;
  setUnpaired: Dispatch<SetStateAction<boolean>>;
}>;
const TICK_MS = 1000;
const without = (offers: readonly LiveOffer[], stationId: string): readonly LiveOffer[] => offers.filter((o) => o.stationId !== stationId);
async function pollOne(key: StoredGuardian, p: Poller): Promise<void> {
  const o = p.options.current;
  const result = await fetchLive(o.fetchFn ?? fetch, key.guardianKey);
  if (result.kind === "unauthorized") {
    clearGuardian(o.storage ?? window.localStorage, key.stationId);
    p.keys.current = afterPoll(p.keys.current, key.stationId, "unauthorized").keys;
    p.setKeys(p.keys.current);
    p.setUnpaired(true);
    p.setLive((offers) => without(offers, key.stationId));
  } else if (result.kind === "live") {
    const offer: LiveOffer = { stationId: key.stationId, nickname: key.nickname, sessionId: result.sessionId, token: result.token, expiresAt: result.expiresAt };
    p.setLive((offers) => [...without(offers, key.stationId), offer]);
  } else if (result.kind === "idle") {
    p.setLive((offers) => without(offers, key.stationId));
  }
}
export function useStandby(options: Options): UseStandby {
  const [keys, setKeys] = useState<readonly StoredGuardian[]>(() => listGuardians(options.storage ?? window.localStorage).slice(0, MAX_STATIONS_PER_BROWSER));
  const [live, setLive] = useState<readonly LiveOffer[]>([]);
  const [unpaired, setUnpaired] = useState(false);
  const keysRef = useRef(keys);
  const optionsRef = useRef(options);
  const last = useRef<Record<string, number>>({});
  const busy = useRef(new Set<string>());
  useEffect(() => { optionsRef.current = options; });
  useEffect(() => {
    const poller: Poller = { options: optionsRef, keys: keysRef, setKeys, setLive, setUnpaired };
    const run = (): void => {
      const now = (optionsRef.current.now ?? Date.now)();
      for (const stationId of nextPolls(keysRef.current, last.current, now, document.visibilityState === "visible")) {
        const key = keysRef.current.find((k) => k.stationId === stationId);
        if (key === undefined || busy.current.has(stationId)) continue;
        last.current = { ...last.current, [stationId]: now };
        busy.current.add(stationId);
        void pollOne(key, poller).finally(() => busy.current.delete(stationId));
      }
    };
    run();
    const timer = keysRef.current.length === 0 ? undefined : setInterval(run, TICK_MS);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, []);
  const forget = useCallback((stationId: string): void => {
    keysRef.current = keysRef.current.filter((k) => k.stationId !== stationId);
    setKeys(keysRef.current);
    setLive((offers) => without(offers, stationId));
  }, []);
  return { keys, live, unpaired, forget };
}
