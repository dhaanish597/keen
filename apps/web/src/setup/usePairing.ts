import { useCallback, useEffect, useRef, useState } from "react";
import type { GuardianSummary, PairingCodeResponse } from "@keen/engine/switchboard";
import { useGuardianPolling } from "./guardian-poll.ts";
import { fetchGuardians, fetchPairingCode, unpairGuardian } from "./pair-api.ts";
import type { StoredStation } from "./stations-client.ts";
export type PairingState = Readonly<{
  phase: "loading" | "ready" | "failed";
  pairing: PairingCodeResponse | null;
  guardians: readonly GuardianSummary[] | null;
  expired: boolean;
  /** Guardians who appeared after the first list, so the step can announce each arrival once. */
  arrived: number;
}>;
export type UsePairing = Readonly<{ state: PairingState; newCode: () => void; unpair: (gid: string) => Promise<void> }>;
const START: PairingState = { phase: "loading", pairing: null, guardians: null, expired: false, arrived: 0 };
/** The new list in the state. Guardians that were not in the previous list count as arrivals; the first list counts none. */
function withGuardians(s: PairingState, guardians: readonly GuardianSummary[] | null): PairingState {
  if (guardians === null) return s;
  const known = new Set(s.guardians?.map((g) => g.gid));
  const added = s.guardians === null ? 0 : guardians.filter((g) => !known.has(g.gid)).length;
  return { ...s, guardians, arrived: s.arrived + added };
}
/**
 * A pairing code and the paired list for this station. The code is asked for once and again on request. The list is
 * asked for every 5 s while the code is live and the page is visible, and once when the page becomes visible again,
 * so a family member who pairs while the code is on screen shows up (bugfix-android-device, bug 3).
 */
export function usePairing(fetchFn: typeof fetch, station: StoredStation | null, now: () => number): UsePairing {
  const [state, setState] = useState<PairingState>(station === null ? { ...START, phase: "failed" } : START);
  const alive = useRef(true);
  const credential = station?.credential ?? null;
  const load = useCallback(async (): Promise<void> => {
    if (credential === null) return;
    setState((s) => ({ ...s, phase: "loading" }));
    const [pairing, guardians] = await Promise.all([fetchPairingCode(fetchFn, credential), fetchGuardians(fetchFn, credential)]);
    if (!alive.current) return;
    setState((s) => withGuardians({ ...s, phase: pairing === null ? "failed" : "ready", pairing, expired: false }, guardians));
  }, [fetchFn, credential]);
  useEffect(() => {
    alive.current = true;
    void load();
    return () => void (alive.current = false);
  }, [load]);
  const expiresAt = state.pairing?.expiresAt ?? null;
  useEffect(() => {
    if (expiresAt === null) return;
    const wait = expiresAt - now();
    if (wait <= 0) return setState((s) => (s.expired ? s : { ...s, expired: true }));
    const id = setTimeout(() => setState((s) => ({ ...s, expired: true })), Math.min(wait, 2 ** 31 - 1));
    return () => clearTimeout(id);
  }, [expiresAt, now]);
  const unpair = useCallback(async (gid: string): Promise<void> => {
    if (credential === null) return;
    await unpairGuardian(fetchFn, credential, gid);
    const guardians = await fetchGuardians(fetchFn, credential);
    if (alive.current) setState((s) => withGuardians(s, guardians));
  }, [fetchFn, credential]);
  const refreshGuardians = useCallback(async (): Promise<void> => {
    if (credential === null) return;
    const guardians = await fetchGuardians(fetchFn, credential);
    if (alive.current) setState((s) => withGuardians(s, guardians));
  }, [fetchFn, credential]);
  useGuardianPolling(credential !== null && state.pairing !== null && !state.expired, refreshGuardians);
  return { state, newCode: () => void load(), unpair };
}
