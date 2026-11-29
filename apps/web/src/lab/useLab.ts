// Loads /api/lab once on mount and again only when the reader asks (ops-hardening 11.3). No timer.
import type { LabResponse } from "@keen/engine";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchLab } from "./lab-client.ts";
export type LabState = Readonly<{ status: "loading" | "ready" | "busy" | "down"; lab: LabResponse | null }>;
export type LabApi = Readonly<{ state: LabState; refresh: () => void }>;
const FIRST: LabState = { status: "loading", lab: null };
type Started = Readonly<{ attempt: number; request: ReturnType<typeof fetchLab> }>;
export function useLab(fetchFn: typeof fetch): LabApi {
  const [state, setState] = useState<LabState>(FIRST);
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);
  // StrictMode (development) mounts, unmounts and mounts again; the second pass joins the first request.
  const started = useRef<Started | null>(null);
  useEffect(() => {
    let cancelled = false;
    inFlight.current = true;
    if (started.current?.attempt !== attempt) started.current = { attempt, request: fetchLab(fetchFn) };
    void started.current.request.then((result) => {
      if (cancelled) return;
      inFlight.current = false;
      setState(result.ok ? { status: "ready", lab: result.lab } : { status: result.reason, lab: null });
    });
    return () => {
      cancelled = true;
    };
  }, [fetchFn, attempt]);
  const refresh = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    setState((now) => ({ status: "loading", lab: now.lab }));
    setAttempt((n) => n + 1);
  }, []);
  return { state, refresh };
}
