// Remove this station: the local half (redaction-privacy: delete controls).
import { describe, expect, it, vi } from "vitest";
import { createMemoryPrivateStore, createUnavailablePrivateStore } from "../private/store.ts";
import { SETUP_DONE_KEY } from "../setup/setup-done.ts";
import { STATION_KEY } from "../setup/stations-client.ts";
import { SESSION_SNAPSHOT_KEY } from "../station/core/persist.ts";
import { SETTINGS_KEY } from "./settings-store.ts";
import { VIEWER_KEY } from "./viewer-store.ts";
import { eraseStationData, STATION_LOCAL_KEYS } from "./station-data.ts";
function memoryStorage(seed: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(seed));
  return {
    get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => { data.delete(k); }, setItem: (k, v) => { data.set(k, v); },
  };
}
function fakeIdb(outcome: "success" | "error" | "blocked") {
  const deleted: string[] = [];
  const idb = {
    deleteDatabase(name: string) {
      deleted.push(name);
      const request: Record<string, unknown> = {};
      queueMicrotask(() => (request[`on${outcome}`] as (() => void) | undefined)?.());
      return request;
    },
  } as unknown as IDBFactory;
  return { idb, deleted };
}
const voice = new Blob(["x"], { type: "audio/webm" });
async function seeded() {
  const store = createMemoryPrivateStore();
  await store.putVoice("family.keen", voice);
  await store.putSecret({ has: true, word: "Neelam" });
  const local = memoryStorage({ [STATION_KEY]: "{}", [SETTINGS_KEY]: "{}", [SETUP_DONE_KEY]: "1", [VIEWER_KEY]: "{}", "keen.guardian.abcdefghijklmnop": "{}" });
  const session = memoryStorage({ [SESSION_SNAPSHOT_KEY]: "{}" });
  return { store, local, session };
}
describe("eraseStationData", () => {
  it("removes the station, settings and setup keys, the call snapshot, the voice and the secret word", async () => {
    const { store, local, session } = await seeded();
    const { idb, deleted } = fakeIdb("success");
    const result = await eraseStationData({ local, session, idb, store });
    expect(result).toEqual({ ok: true, failed: [] });
    for (const key of STATION_LOCAL_KEYS) expect(local.getItem(key), key).toBeNull();
    expect(session.getItem(SESSION_SNAPSHOT_KEY)).toBeNull();
    expect(await store.getVoice("family.keen")).toBeNull();
    expect(await store.getSecret()).toEqual({ has: false, word: null });
    expect(deleted).toEqual(["keen-station"]);
  });
  it("leaves the guardian side of this browser alone", async () => {
    const { store, local, session } = await seeded();
    await eraseStationData({ local, session, idb: fakeIdb("success").idb, store });
    expect(local.getItem(VIEWER_KEY)).toBe("{}");
    expect(local.getItem("keen.guardian.abcdefghijklmnop")).toBe("{}");
  });
  it("counts a database delete that is blocked by an open connection as done: the data is already gone", async () => {
    const { store, local, session } = await seeded();
    expect(await eraseStationData({ local, session, idb: fakeIdb("blocked").idb, store })).toEqual({ ok: true, failed: [] });
  });
  it("reports each part that failed and still clears the others", async () => {
    const { local, session } = await seeded();
    const broken = createMemoryPrivateStore();
    broken.deleteVoice = vi.fn(async () => { throw new Error("no"); });
    const result = await eraseStationData({ local, session, idb: fakeIdb("error").idb, store: broken });
    expect(result).toEqual({ ok: false, failed: ["voice", "database"] });
    expect(local.getItem(STATION_KEY)).toBeNull();
  });
  it("works with no IndexedDB and a store that keeps nothing", async () => {
    const { local, session } = await seeded();
    expect(await eraseStationData({ local, session, idb: undefined, store: createUnavailablePrivateStore() })).toEqual({ ok: true, failed: [] });
    expect(local.getItem(STATION_KEY)).toBeNull();
  });
  it("reports a local storage that refuses removal", async () => {
    const { store, session } = await seeded();
    const local = memoryStorage({ [STATION_KEY]: "{}" });
    local.removeItem = () => { throw new Error("denied"); };
    const result = await eraseStationData({ local, session, idb: undefined, store });
    expect(result).toEqual({ ok: false, failed: ["local"] });
  });
});
