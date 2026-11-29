// Keeps the screen on while Keen listens, and takes the lock again when the page comes back
// into view (the browser drops it when the tab is hidden). Live-station 3.1, 3.4.
export type WakeLockStatus = "idle" | "held" | "failed" | "unsupported";

export interface SentinelLike {
  readonly released: boolean;
  release(): Promise<void>;
  addEventListener(type: "release", listener: () => void): void;
  removeEventListener(type: "release", listener: () => void): void;
}

export type WakeLockEnv = Readonly<{
  /** `navigator.wakeLock.request`, or null when the browser has none. */
  request: ((type: "screen") => Promise<SentinelLike>) | null;
  document: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;
}>;

export interface WakeLock {
  hold(): Promise<void>;
  release(): Promise<void>;
}

async function acquire(
  env: WakeLockEnv,
  onStatus: (status: WakeLockStatus) => void,
  wanted: () => boolean,
): Promise<SentinelLike | null> {
  if (env.request === null) {
    onStatus("unsupported");
    return null;
  }
  try {
    const lock = await env.request("screen");
    if (!wanted()) {
      await lock.release();
      return null;
    }
    lock.addEventListener("release", () => wanted() && onStatus("idle"));
    onStatus("held");
    return lock;
  } catch {
    onStatus("failed");
    return null;
  }
}

export function createWakeLock(env: WakeLockEnv, onStatus: (status: WakeLockStatus) => void): WakeLock {
  let wanted = false;
  let sentinel: SentinelLike | null = null;
  let pending: Promise<void> | null = null;
  const take = (): Promise<void> => {
    if (!wanted || pending !== null || (sentinel !== null && !sentinel.released)) return Promise.resolve();
    pending = acquire(env, onStatus, () => wanted)
      .then((lock) => void (sentinel = lock))
      .finally(() => void (pending = null));
    return pending;
  };
  const onVisible = (): void => {
    if (env.document.visibilityState === "visible") void take();
  };
  return {
    async hold() {
      if (!wanted) env.document.addEventListener("visibilitychange", onVisible);
      wanted = true;
      await take();
    },
    async release() {
      wanted = false;
      env.document.removeEventListener("visibilitychange", onVisible);
      await pending;
      const lock = sentinel;
      sentinel = null;
      if (lock !== null && !lock.released) await lock.release().catch(() => undefined);
      onStatus("idle");
    },
  };
}

export function browserWakeLockEnv(): WakeLockEnv {
  const wake = "wakeLock" in navigator ? navigator.wakeLock : null;
  return { request: wake ? (type) => wake.request(type) : null, document };
}
