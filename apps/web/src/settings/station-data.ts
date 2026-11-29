// "Remove this station", the local half: everything the station keeps on this device. The family's
// recording and the secret word live in IndexedDB; settings, setup status and the station credential
// in localStorage; the call snapshot in sessionStorage. The guardian side of the same browser
// (`keen.viewer`, `keen.guardian.*`) is a different role and is left alone.
import { DB_NAME, PrivateStoreError, type PrivateStore } from "../private/store.ts";
import { SETUP_DONE_KEY } from "../setup/setup-done.ts";
import { STATION_KEY } from "../setup/stations-client.ts";
import { SESSION_SNAPSHOT_KEY } from "../station/core/persist.ts";
import { SETTINGS_KEY } from "./settings-store.ts";
export const STATION_LOCAL_KEYS: readonly string[] = [STATION_KEY, SETTINGS_KEY, SETUP_DONE_KEY];
export type ErasePart = "local" | "voice" | "secret" | "database";
export type EraseResult = Readonly<{ ok: boolean; failed: readonly ErasePart[] }>;
export type EraseDeps = Readonly<{
  local: Storage;
  session: Storage;
  idb: IDBFactory | undefined;
  /** The opened private store, or null when it could not be opened. */
  store: PrivateStore | null;
}>;
function removeKeys(storage: Storage, keys: readonly string[]): boolean {
  let ok = true;
  for (const key of keys) {
    try {
      storage.removeItem(key);
    } catch {
      ok = false; // keep going: the other keys should still go
    }
  }
  return ok;
}
async function attempt(run: () => Promise<unknown>): Promise<boolean> {
  try {
    await run();
    return true;
  } catch (error) {
    return error instanceof PrivateStoreError && error.kind === "unavailable"; // nothing was kept, so nothing to clear
  }
}
/** A delete held up by an open connection (`blocked`) finishes when this page goes: the data is already emptied. */
function deleteDatabase(idb: IDBFactory): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const request = idb.deleteDatabase(DB_NAME);
      request.onsuccess = () => resolve(true);
      request.onblocked = () => resolve(true);
      request.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}
/** Clears this device. Never throws: it reports which parts failed so the screen can say so. */
export async function eraseStationData(deps: EraseDeps): Promise<EraseResult> {
  const failed: ErasePart[] = [];
  const { store, idb } = deps;
  if (store !== null) {
    if (!(await attempt(() => store.deleteVoice("family.keen")))) failed.push("voice");
    if (!(await attempt(() => store.putSecret({ has: false, word: null })))) failed.push("secret");
  }
  const sessionOk = removeKeys(deps.session, [SESSION_SNAPSHOT_KEY]);
  if (!removeKeys(deps.local, STATION_LOCAL_KEYS) || !sessionOk) failed.push("local");
  if (idb !== undefined && !(await deleteDatabase(idb))) failed.push("database");
  return { ok: failed.length === 0, failed };
}
