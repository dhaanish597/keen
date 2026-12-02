// Android Chrome returns [] from getVoices() until the page has asked once; the list fills a moment
// later and `voiceschanged` fires (measured on a Samsung F15: 0 voices at first, 6 a second later).
// So the station asks when listening starts, and a line waits briefly for the list if it is still empty.

/** The part of `SpeechSynthesis` this file needs, so tests can fake it. */
export interface VoiceSource {
  getVoices(): readonly SpeechSynthesisVoice[];
  addEventListener(type: "voiceschanged", listener: () => void): void;
  removeEventListener(type: "voiceschanged", listener: () => void): void;
}

/** How long a line waits for `voiceschanged` when the voice list is empty. */
export const VOICE_WAIT_MS = 1_500;

/** Asks for the voices once, which is what makes Android start loading them. */
export function primeVoices(synth: Pick<VoiceSource, "getVoices"> | null): void {
  synth?.getVoices();
}

/**
 * The installed voices. An empty list with a synthesiser present waits for `voiceschanged`, or for
 * `waitMs`, whichever is first, then returns whatever the list holds. Never rejects.
 */
export function waitForVoices(synth: VoiceSource | null, waitMs: number = VOICE_WAIT_MS): Promise<readonly SpeechSynthesisVoice[]> {
  if (synth === null) return Promise.resolve([]);
  const now = synth.getVoices();
  if (now.length > 0) return Promise.resolve(now);
  return new Promise((resolve) => {
    const finish = (): void => {
      clearTimeout(timer);
      synth.removeEventListener("voiceschanged", finish);
      resolve(synth.getVoices());
    };
    const timer = setTimeout(finish, waitMs);
    synth.addEventListener("voiceschanged", finish);
  });
}
