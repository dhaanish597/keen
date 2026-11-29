import { useCallback, useEffect, useRef, useState } from "react";
import type { GuardianSummary, PairingCodeResponse } from "@keen/engine/switchboard";
import { fetchGuardians, fetchPairingCode, unpairGuardian } from "./pair-api.ts";
import type { StoredStation } from "./stations-client.ts";
export type PairingState = Readonly<{
  phase: "loading" | "ready" | "failed";
  pairing: PairingCodeResponse | null;
  guardians: readonly GuardianSummary[] | null;
  expired: boolean;
}>;
export type UsePairing = Readonly<{ state: PairingState; newCode: () => void; unpair: (gid: string) => Promise<void> }>;
const START: PairingState = { phase: "loading", pairing: null, guardians: null, expired: false };
/** A pairing code and the paired list for this station. It asks again on request, never on a timer. */
export function usePairing(fetchFn: typeof fetch, station: StoredStation | null, now: () => number): UsePairing {
  const [state, setState] = useState<PairingState>(station === null ? { ...START, phase: "failed" } : START);
  const alive = useRef(true);
  const credential = station?.credential ?? null;
  const load = useCallback(async (): Promise<void> => {
    if (credential === null) return;
    setState((s) => ({ ...s, phase: "loading" }));
    const [pairing, guardians] = await Promise.all([fetchPairingCode(fetchFn, credential), fetchGuardians(fetchFn, credential)]);
    if (!alive.current) return;
    setState((s) => ({ phase: pairing === null ? "failed" : "ready", pairing, guardians: guardians ?? s.guardians, expired: false }));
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
    if (alive.current && guardians !== null) setState((s) => ({ ...s, guardians }));
  }, [fetchFn, credential]);
  return { state, newCode: () => void load(), unpair };
}
