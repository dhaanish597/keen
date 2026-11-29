import { describe, expect, it, vi } from "vitest";
import { STATION_KEY, clearStation, createStation, loadStation, saveStation } from "./stations-client.ts";

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  };
}
const GOOD = { ok: true, stationId: "abcdefghijklmnop", stationCredential: "cred-123", nickname: "Amma", lang: "hi" };
const fetchOf = (response: () => Promise<Response>) => vi.fn(response) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("createStation", () => {
  it("posts the nickname and language as JSON to /api/stations and returns the station", async () => {
    const fetchFn = fetchOf(async () => json(GOOD));
    const result = await createStation(fetchFn, { nickname: "Amma", lang: "hi" });
    expect(result).toEqual({ ok: true, station: { stationId: GOOD.stationId, credential: "cred-123", nickname: "Amma", lang: "hi" } });
    const [url, init] = (fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/stations");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(String(init.body))).toEqual({ nickname: "Amma", lang: "hi" });
  });
  it("reports a network failure", async () => {
    expect(await createStation(fetchOf(async () => Promise.reject(new Error("offline"))), { nickname: "A", lang: "en" })).toEqual({
      ok: false,
      reason: "network",
    });
  });
  it("reports a refusal, a rate limit and a malformed answer without throwing", async () => {
    const req = { nickname: "A", lang: "en" } as const;
    expect(await createStation(fetchOf(async () => json({ ok: false, error: "x" }, 400)), req)).toEqual({ ok: false, reason: "rejected" });
    expect(await createStation(fetchOf(async () => json({ ok: false, error: "x" }, 429)), req)).toEqual({ ok: false, reason: "rate_limited" });
    expect(await createStation(fetchOf(async () => json({ ok: true })), req)).toEqual({ ok: false, reason: "invalid" });
    expect(await createStation(fetchOf(async () => new Response("<html>", { status: 200 })), req)).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("station storage", () => {
  const station = { stationId: GOOD.stationId, credential: "cred-123", nickname: "Amma", lang: "hi" } as const;
  it("saves and loads the station under keen.station", () => {
    const storage = memoryStorage();
    saveStation(storage, station);
    expect(STATION_KEY).toBe("keen.station");
    expect(loadStation(storage)).toEqual(station);
  });
  it("ignores and removes a damaged value", () => {
    const storage = memoryStorage();
    storage.setItem(STATION_KEY, "{nope");
    expect(loadStation(storage)).toBeNull();
    expect(storage.getItem(STATION_KEY)).toBeNull();
    storage.setItem(STATION_KEY, JSON.stringify({ stationId: "x" }));
    expect(loadStation(storage)).toBeNull();
  });
  it("clears the station", () => {
    const storage = memoryStorage();
    saveStation(storage, station);
    clearStation(storage);
    expect(loadStation(storage)).toBeNull();
  });
  it("survives a storage that throws", () => {
    const broken = { ...memoryStorage(), getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } } as Storage;
    expect(loadStation(broken)).toBeNull();
    expect(() => saveStation(broken, station)).not.toThrow();
  });
});
