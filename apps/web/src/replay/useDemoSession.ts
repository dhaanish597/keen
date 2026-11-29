// Creates the demo session when a Replay run mounts, and closes its room when the run goes away.
// React's StrictMode mounts, unmounts and mounts again in development: the session is created once,
// and the close waits one tick so the second mount can cancel it.
import type { Lang } from "@keen/engine";
import { useEffect, useRef, useState } from "react";
import type { DemoRoom, DemoSession } from "./demo-room.ts";

export type DemoSessionState =
  | Readonly<{ phase: "creating" }>
  | Readonly<{ phase: "ready"; session: DemoSession }>
  | Readonly<{ phase: "failed"; reason: "rate_limited" | "failed" }>;

/** How long Play waits for the station socket before it goes ahead anyway. */
export const CONNECT_WAIT_MS = 4_000;

export function useDemoSession(room: DemoRoom, lang: Lang): DemoSessionState {
  const [state, setState] = useState<DemoSessionState>({ phase: "creating" });
  const started = useRef(false);
  const closing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    clearTimeout(closing.current);
    if (!started.current) {
      started.current = true;
      void room.create(lang).then((result) => setState(result.ok ? { phase: "ready", session: result.session } : { phase: "failed", reason: result.reason }));
    }
    return () => {
      closing.current = setTimeout(() => room.close(), 0);
    };
  }, [room, lang]);
  return state;
}

/** True once the station socket is open, or after `CONNECT_WAIT_MS`, so Play is never stuck. */
export function useRoomReady(room: DemoRoom, active: boolean): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!active) return;
    if (room.status() === "open") return setReady(true);
    const off = room.subscribe((event) => {
      if (event.type === "status" && event.status === "open") setReady(true);
    });
    const timer = setTimeout(() => setReady(true), CONNECT_WAIT_MS);
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [room, active]);
  return ready;
}
