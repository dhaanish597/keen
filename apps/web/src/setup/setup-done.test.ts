import { describe, expect, it } from "vitest";
import { SETUP_DONE_KEY, isSetupDone, markSetupDone } from "./setup-done.ts";
import { STATION_KEY } from "./stations-client.ts";
const memory = (): Storage => {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null, key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => void data.delete(k), setItem: (k, v) => void data.set(k, v) };
};
describe("setup done", () => {
  it("is false on a fresh device, true once marked, and true for a registered station", () => {
    const s = memory();
    expect(isSetupDone(s)).toBe(false);
    markSetupDone(s);
    expect(s.getItem(SETUP_DONE_KEY)).toBe("1");
    expect(isSetupDone(s)).toBe(true);
    const registered = memory();
    registered.setItem(STATION_KEY, JSON.stringify({ stationId: "s", credential: "c", nickname: "Amma", lang: "en" }));
    expect(isSetupDone(registered)).toBe(true);
  });
  it("treats unusable storage as not done", () => {
    const broken = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } } as unknown as Storage;
    expect(isSetupDone(broken)).toBe(false);
    expect(() => markSetupDone(broken)).not.toThrow();
  });
});
