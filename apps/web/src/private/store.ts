// The only place the family voice line and the secret word are kept: IndexedDB on the station.
// Nothing here is ever sent, logged or put in localStorage (the-keen R5.3, R6.2, P36).
import { z } from "zod";

export type VoiceId = "family.keen";
/**
 * The family's secret word. `word` is the spelling as typed; `hindi` and `tamil` are optional spellings for a
 * recogniser that writes the word in Devanagari or Tamil script. An older record with only `word` still reads.
 */
export type Secret = Readonly<{ has: boolean; word: string | null; hindi?: string | null; tamil?: string | null }>;
export type VoiceMeta = Readonly<{ durationMs: number }>;

export interface PrivateStore {
  getVoice(id: VoiceId): Promise<Blob | null>;
  putVoice(id: VoiceId, clip: Blob, meta?: VoiceMeta): Promise<void>;
  deleteVoice(id: VoiceId): Promise<void>;
  getSecret(): Promise<Secret>;
  putSecret(value: Secret): Promise<void>;
}

export type PrivateStoreErrorKind = "unavailable" | "quota" | "failed";

export class PrivateStoreError extends Error {
  readonly kind: PrivateStoreErrorKind;
  constructor(kind: PrivateStoreErrorKind, message: string) {
    super(message);
    this.name = "PrivateStoreError";
    this.kind = kind;
  }
}

const NO_SECRET: Secret = { has: false, word: null };
export const MAX_SECRET_CHARS = 32;

const Spelling = z.string().min(1).max(MAX_SECRET_CHARS).nullable().optional();
const SecretSchema = z
  .object({ has: z.boolean(), word: z.string().min(1).max(MAX_SECRET_CHARS).nullable(), hindi: Spelling, tamil: Spelling })
  .strict()
  .refine((value) => value.has || (value.word === null && !value.hindi && !value.tamil), { message: "a word needs has: true" });
const VoiceRecordSchema = z.object({ blob: z.instanceof(Blob), mime: z.string(), durationMs: z.number() });

function checkSecret(value: Secret): Secret {
  const parsed = SecretSchema.safeParse(value);
  if (!parsed.success) throw new PrivateStoreError("failed", "The secret word must be 1 to 32 characters.");
  return parsed.data;
}

export function createMemoryPrivateStore(): PrivateStore {
  const voices = new Map<VoiceId, Blob>();
  let secret: Secret = NO_SECRET;
  return {
    getVoice: async (id) => voices.get(id) ?? null,
    putVoice: async (id, clip) => void voices.set(id, clip),
    deleteVoice: async (id) => void voices.delete(id),
    getSecret: async () => secret,
    putSecret: async (value) => {
      secret = checkSecret(value);
    },
  };
}

/** What the station uses when IndexedDB is missing or refused: no voice, no word, nothing kept. */
export function createUnavailablePrivateStore(): PrivateStore {
  const refuse = async (): Promise<never> => {
    throw new PrivateStoreError("unavailable", "This browser cannot keep recordings.");
  };
  return {
    getVoice: async () => null,
    putVoice: refuse,
    deleteVoice: async () => undefined,
    getSecret: async () => NO_SECRET,
    putSecret: refuse,
  };
}

export const DB_NAME = "keen-station";
const STORE = "private";
const voiceKey = (id: VoiceId): string => `voice/${id}`;
const SECRET_KEY = "secret";

function toError(error: unknown, fallback: PrivateStoreErrorKind = "failed"): PrivateStoreError {
  if (error instanceof PrivateStoreError) return error;
  const name = error instanceof DOMException ? error.name : "";
  if (name === "QuotaExceededError") return new PrivateStoreError("quota", "There is no room to keep the recording.");
  return new PrivateStoreError(fallback, "The recording could not be read or saved.");
}

function waitFor<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(toError(request.error));
  });
}

function openDatabase(idb: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = idb.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(toError(request.error, "unavailable"));
  });
}

function writeTransaction(db: IDBDatabase, work: (store: IDBObjectStore) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(toError(tx.error));
    tx.onabort = () => reject(toError(tx.error));
    work(tx.objectStore(STORE));
  });
}

function readValue(db: IDBDatabase, key: string): Promise<unknown> {
  try {
    return waitFor(db.transaction(STORE, "readonly").objectStore(STORE).get(key));
  } catch (error) {
    return Promise.reject(toError(error));
  }
}

export async function openPrivateStore(idb: IDBFactory): Promise<PrivateStore> {
  const db = await openDatabase(idb);
  return {
    async getVoice(id) {
      const parsed = VoiceRecordSchema.safeParse(await readValue(db, voiceKey(id)));
      return parsed.success ? parsed.data.blob : null;
    },
    putVoice: (id, clip, meta) =>
      writeTransaction(db, (store) => {
        store.put({ blob: clip, mime: clip.type, durationMs: meta?.durationMs ?? 0 }, voiceKey(id));
      }),
    deleteVoice: (id) => writeTransaction(db, (store) => void store.delete(voiceKey(id))),
    async getSecret() {
      const stored = await readValue(db, SECRET_KEY);
      if (stored === undefined) return NO_SECRET;
      // A record that is there but does not parse is an error, never "no secret": the station must not send text unmasked.
      const parsed = SecretSchema.safeParse(stored);
      if (!parsed.success) throw new PrivateStoreError("failed", "The secret word could not be read.");
      return parsed.data;
    },
    putSecret: async (value) => {
      const checked = checkSecret(value);
      await writeTransaction(db, (store) => void store.put(checked, SECRET_KEY));
    },
  };
}

export type OpenedStore = Readonly<{ store: PrivateStore; available: boolean }>;

/** Opens IndexedDB, or falls back to a store that keeps nothing and says so through `available`. */
export async function openPrivateStoreSafe(idb: IDBFactory | undefined): Promise<OpenedStore> {
  if (idb === undefined) return { store: createUnavailablePrivateStore(), available: false };
  try {
    return { store: await openPrivateStore(idb), available: true };
  } catch {
    return { store: createUnavailablePrivateStore(), available: false };
  }
}
