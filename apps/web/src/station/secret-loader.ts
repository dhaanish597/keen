// Reads the family's secret word from the private store and hands it to the runtime. A read that fails is retried once; if it
// fails again the state is `unreadable`, and the runtime sends no text until a later read works (bugfix-secret-word-mask, Expected 5).
import { spellingsOf } from "../private/spellings.ts";
import type { PrivateStore } from "../private/store.ts";
import type { SecretState, StationRuntime } from "./runtime-types.ts";

const RETRY_MS = 500;
/** While the word is unreadable the station tries again about this often. */
export const RETRY_EVERY_MS = 15_000;

export type LoaderOptions = Readonly<{ wait?: (ms: number) => Promise<void>; everyMs?: number }>;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export async function readSecretState(store: PrivateStore, wait: (ms: number) => Promise<void> = sleep): Promise<SecretState> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const spellings = spellingsOf(await store.getSecret());
      return spellings.length === 0 ? { kind: "none" } : { kind: "ready", spellings };
    } catch {
      if (attempt === 0) await wait(RETRY_MS);
    }
  }
  return { kind: "unreadable" };
}

export async function loadSecretInto(runtime: Pick<StationRuntime, "setSecret">, store: PrivateStore, options: LoaderOptions = {}): Promise<void> {
  runtime.setSecret(await readSecretState(store, options.wait));
}

/** Loads the word, and keeps trying every `everyMs` while it cannot be read. Returns a function that stops it. */
export function watchSecret(runtime: Pick<StationRuntime, "setSecret">, store: PrivateStore, options: LoaderOptions = {}): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const round = async (): Promise<void> => {
    const state = await readSecretState(store, options.wait);
    if (stopped) return;
    runtime.setSecret(state);
    if (state.kind === "unreadable") timer = setTimeout(() => void round(), options.everyMs ?? RETRY_EVERY_MS);
  };
  void round();
  return () => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
  };
}
