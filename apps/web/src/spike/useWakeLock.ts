import { useEffect, useState } from "react";

export type WakeLockStatus = "unsupported" | "idle" | "held" | `failed: ${string}`;

const SUPPORTED = (): boolean => "wakeLock" in navigator;

async function acquire(onStatus: (status: WakeLockStatus) => void): Promise<WakeLockSentinel | null> {
  try {
    const sentinel = await navigator.wakeLock.request("screen");
    onStatus("held");
    sentinel.addEventListener("release", () => onStatus("idle"), { once: true });
    return sentinel;
  } catch (error) {
    onStatus(`failed: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/** Holds a screen wake lock while `active`, and takes it again when the tab becomes visible. */
export function useWakeLock(active: boolean): WakeLockStatus {
  const [status, setStatus] = useState<WakeLockStatus>(SUPPORTED() ? "idle" : "unsupported");
  useEffect(() => {
    if (!active || !SUPPORTED()) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const take = async (): Promise<void> => {
      if (cancelled || (sentinel && !sentinel.released)) return;
      sentinel = await acquire(setStatus);
      if (cancelled) void sentinel?.release();
    };
    const onVisible = (): void => {
      if (document.visibilityState === "visible") void take();
    };
    void take();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release();
      setStatus("idle");
    };
  }, [active]);
  return status;
}
