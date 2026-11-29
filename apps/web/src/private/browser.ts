// The browser pieces the recorder and the setup steps need. Thin on purpose: logic lives in
// recorder.ts and store.ts, which are tested without a browser.
import type { MediaRecorderLike, RecorderDeps } from "./recorder.ts";

export type BrowserRecorderDeps = Omit<RecorderDeps, "onAutoStop">;

/** Null when the browser has no MediaRecorder or no microphone API. */
export function browserRecorderDeps(): BrowserRecorderDeps | null {
  if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;
  return {
    isTypeSupported: (type) => MediaRecorder.isTypeSupported(type),
    getUserMedia: () => navigator.mediaDevices.getUserMedia({ audio: true }),
    createMediaRecorder: (stream, mimeType) => new MediaRecorder(stream, { mimeType }) as unknown as MediaRecorderLike,
    now: () => Date.now(),
  };
}

/** Asks the browser not to clear the recording when space runs low. False when it will not say yes. */
export async function persistStorage(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

/** Plays a clip once for the setup preview. Resolves when it ends or cannot play. */
export function playBlob(clip: Blob): Promise<void> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(clip);
    const audio = new Audio(url);
    const done = (): void => {
      URL.revokeObjectURL(url);
      resolve();
    };
    audio.onended = done;
    audio.onerror = done;
    audio.play().catch(done);
  });
}
