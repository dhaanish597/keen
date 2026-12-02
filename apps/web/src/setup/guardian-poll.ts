// Asks for the paired list on a timer, only while it can matter (bugfix-android-device, bug 3).
import { useEffect, useRef } from "react";

/** How often the pair step asks who has paired while its code is live and the page is visible. */
export const GUARDIAN_POLL_MS = 5_000;

/**
 * Calls `refresh` every GUARDIAN_POLL_MS while `active` and the page is visible, and once when the page becomes
 * visible again. Nothing runs while the page is hidden or `active` is false, and a call is never started while the
 * previous one is still waiting.
 */
export function useGuardianPolling(active: boolean, refresh: () => Promise<void>): void {
  const latest = useRef(refresh);
  useEffect(() => void (latest.current = refresh));
  useEffect(() => {
    if (!active) return;
    let busy = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const run = (): void => {
      if (busy) return;
      busy = true;
      void latest.current().finally(() => void (busy = false));
    };
    const stop = (): void => {
      if (timer !== null) clearInterval(timer);
      timer = null;
    };
    const start = (): void => {
      stop();
      timer = setInterval(run, GUARDIAN_POLL_MS);
    };
    const onVisibility = (): void => {
      if (document.visibilityState !== "visible") return stop();
      run();
      start();
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active]);
}
