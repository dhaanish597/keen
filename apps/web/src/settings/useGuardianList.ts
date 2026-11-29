import { useCallback, useEffect, useRef, useState } from "react";
import type { GuardianSummary } from "@keen/engine/switchboard";
import { fetchGuardians, unpairGuardian } from "../setup/pair-api.ts";
export type GuardianList = Readonly<{
  status: "loading" | "ready" | "failed";
  guardians: readonly GuardianSummary[];
  reload: () => void;
  unpair: (gid: string) => Promise<void>;
}>;
/** Who is paired with this station. It asks `GET /api/stations/me` once, and again on request or after an unpair. */
export function useGuardianList(fetchFn: typeof fetch, credential: string | null): GuardianList {
  const [state, setState] = useState<Pick<GuardianList, "status" | "guardians">>({ status: credential === null ? "ready" : "loading", guardians: [] });
  const alive = useRef(true);
  const load = useCallback(async (): Promise<void> => {
    if (credential === null) return;
    const list = await fetchGuardians(fetchFn, credential);
    if (!alive.current) return;
    setState((s) => (list === null ? { ...s, status: "failed" } : { status: "ready", guardians: list }));
  }, [fetchFn, credential]);
  useEffect(() => {
    alive.current = true;
    void load();
    return () => void (alive.current = false);
  }, [load]);
  const unpair = useCallback(async (gid: string): Promise<void> => {
    if (credential === null) return;
    await unpairGuardian(fetchFn, credential, gid);
    await load();
  }, [fetchFn, credential, load]);
  return { ...state, reload: () => { setState((s) => ({ ...s, status: "loading" })); void load(); }, unpair };
}
