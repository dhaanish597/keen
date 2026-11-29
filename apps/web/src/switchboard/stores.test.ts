import { describe, expect, it } from "vitest";
import { STATION_KEY, loadStation, saveStation } from "./station-store.ts";
import { GUARDIAN_PREFIX, clearGuardian, guardianKeyName, listGuardians, loadGuardian, saveGuardian } from "./guardian-store.ts";
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => { data.delete(k); }, setItem: (k, v) => { data.set(k, v); },
  };
}
const STATION = "abcdefghijklmnop";
const GID = "guardian0001";
const guardian = { stationId: STATION, gid: GID, guardianKey: `v1.gk.${STATION}.${GID}.${"m".repeat(43)}`, nickname: "Amma", lang: "hi" as const };
describe("guardian store (R5.2)", () => {
  it("keys each guardian by station under keen.guardian.<stationId>", () => {
    expect(guardianKeyName(STATION)).toBe(`keen.guardian.${STATION}`);
    expect(GUARDIAN_PREFIX).toBe("keen.guardian.");
  });
  it("round-trips, lists and clears", () => {
    const storage = memoryStorage();
    saveGuardian(storage, guardian);
    expect(loadGuardian(storage, STATION)).toEqual(guardian);
    expect(listGuardians(storage)).toEqual([guardian]);
    clearGuardian(storage, STATION);
    expect(loadGuardian(storage, STATION)).toBeNull();
  });
  it("drops a stored value that fails the schema or whose key disagrees with its station and gid", () => {
    const storage = memoryStorage();
    storage.setItem(guardianKeyName(STATION), "{nope");
    expect(loadGuardian(storage, STATION)).toBeNull();
    expect(storage.getItem(guardianKeyName(STATION))).toBeNull();
    saveGuardian(storage, { ...guardian, gid: "otherguard01" });
    expect(loadGuardian(storage, STATION)).toBeNull();
    storage.setItem(guardianKeyName(STATION), JSON.stringify({ ...guardian, extra: 1 }));
    expect(loadGuardian(storage, STATION)).toBeNull();
  });
  it("a value saved for one station is not found under another", () => {
    const storage = memoryStorage();
    saveGuardian(storage, guardian);
    expect(loadGuardian(storage, "zzzzzzzzzzzzzzzz")).toBeNull();
  });
  it("does not throw when storage refuses writes", () => {
    const refusing = { ...memoryStorage(), setItem: () => { throw new Error("quota"); } } as Storage;
    expect(() => saveGuardian(refusing, guardian)).not.toThrow();
  });
});
describe("roles never share keys", () => {
  it("the station key and guardian keys are different, and neither store reads the other's value", () => {
    const storage = memoryStorage();
    saveStation(storage, { stationId: STATION, credential: "cred", nickname: "Amma", lang: "en" });
    saveGuardian(storage, guardian);
    expect(STATION_KEY).toBe("keen.station");
    expect(guardianKeyName(STATION).startsWith(STATION_KEY)).toBe(false);
    expect(listGuardians(storage)).toEqual([guardian]);
    expect(loadStation(storage)?.credential).toBe("cred");
    const swapped = memoryStorage();
    swapped.setItem(STATION_KEY, JSON.stringify(guardian));
    swapped.setItem(guardianKeyName(STATION), JSON.stringify({ stationId: STATION, credential: "cred", nickname: "Amma", lang: "en" }));
    expect(loadStation(swapped)).toBeNull();
    expect(loadGuardian(swapped, STATION)).toBeNull();
  });
  it("a guardian's key never appears in the station value and a station credential never in a guardian value", () => {
    const storage = memoryStorage();
    saveStation(storage, { stationId: STATION, credential: "v1.sk.credential", nickname: "Amma", lang: "en" });
    saveGuardian(storage, guardian);
    expect(storage.getItem(STATION_KEY)).not.toContain("gk.");
    expect(storage.getItem(guardianKeyName(STATION))).not.toContain("v1.sk.");
  });
});
