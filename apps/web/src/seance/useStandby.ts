// A paired browser waits for its next call: it asks each stored key whether a call is live, at most
// every 20 s and only while the page is visible (seance-view R2.1, R2.4, D24).
import { useCallback, useEffect, useRef, useState } from "react";
import { clearGuardian, listGuardians, type StoredGuardian } from "../switchboard/guardian-store.ts";
import { MAX_STATIONS_PER_BROWSER, afterPoll, nextPolls } from "./standby.ts";
import { fetchLive } from "./standby-client.ts";
export type LiveOffer = Readonly<{ stationId: string; nickname: string; sessionId: string; token: string; expiresAt: number }>;
export type UseStandby = Readonly<{ keys: readonly StoredGuardian[]; live: readonly LiveOffer[]; unpaired: boolean }>;
const TICK_MS = 1000;
export function useStandby(options: Readonly<{ storage?: Storage; fetchFn?: typeof fetch; now?: () => number }>): UseStandby {
  const [keys, setKeys] = useState<readonly StoredGuardian[]>(() => listGuardians(options.storage ?? window.localStorage).slice(0, MAX_STATIONS_PER_BROWSER));
  const [live, setLive] = useState<readonly LiveOffer[]>([]);
  const [unpaired, setUnpaired] = useState(false);
  const keysRef = useRef(keys);
  const last = useRef<Record<string, number>>({});
  const busy = useRef(new Set<string>());
  const optsRef = useRef(options);
  useEffect(() => { optsRef.current = options; });
  const poll = useCallback(async (key: StoredGuardian): Promise<void> => {
    const o = optsRef.current;
    busy.current.add(key.stationId);
    const result = await fetchLive(o.fetchFn ?? fetch, key.guardianKey);
    busy.current.delete(key.stationId);
    if (result.kind === "unauthorized") {
      clearGuardian(o.storage ?? window.localStorage, key.stationId);
      const next = afterPoll(keysRef.current, key.stationId, "unauthorized");
      keysRef.current = next.keys;
      setKeys(next.keys);
      setUnpaired(true);
      setLive((offers) => offers.filter((offer) => offer.stationId !== key.stationId));
    } else if (result.kind === "live") {
      const offer: LiveOffer = { stationId: key.stationId, nickname: key.nickname, sessionId: result.sessionId, token: result.token, expiresAt: result.expiresAt };
      setLive((offers) => [...offers.filter((x) => x.stationId !== key.stationId), offer]);
    } else if (result.kind === "idle") {
      setLive((offers) => offers.filter((offer) => offer.stationId !== key.stationId));
    }
  }, []);
  useEffect(() => {
    const run = (): void => {
      const now = (optsRef.current.now ?? Date.now)();
      const due = nextPolls(keysRef.current, last.current, now, document.visibilityState === "visible");
      for (const stationId of due) {
        const key = keysRef.current.find((k) => k.stationId === stationId);
        if (key === undefined || busy.current.has(stationId)) continue;
        last.current = { ...last.current, [stationId]: now };
        void poll(key);
      }
    };
    run();
    const timer = keysRef.current.length === 0 ? undefined : setInterval(run, TICK_MS);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [poll]);
  return { keys, live, unpaired };
}
