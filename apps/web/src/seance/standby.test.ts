import { describe, expect, it } from "vitest";
import type { StoredGuardian } from "../switchboard/guardian-store.ts";
import { LIVE_POLL_MS, MAX_STATIONS_PER_BROWSER, afterPoll, nextPolls } from "./standby.ts";
const key = (n: number): StoredGuardian => ({
  stationId: `station${String(n).padStart(9, "0")}`, gid: `gid${String(n).padStart(9, "0")}`,
  guardianKey: `v1.gk.station${String(n).padStart(9, "0")}.gid${String(n).padStart(9, "0")}.mac`, nickname: `Amma${n}`, lang: "en",
});
const keys = [key(1), key(2), key(3), key(4)];
describe("nextPolls (seance-view R2.1, D24)", () => {
  it("polls every key that was never polled, at most 3 stations", () => {
    expect(MAX_STATIONS_PER_BROWSER).toBe(3);
    expect(nextPolls(keys, {}, 1000, true)).toEqual(keys.slice(0, 3).map((k) => k.stationId));
  });
  it("polls a key at most once per 20 s: 19,999 ms is too soon and 20,000 ms is due", () => {
    expect(LIVE_POLL_MS).toBe(20_000);
    const last = { [key(1).stationId]: 5000 };
    expect(nextPolls([key(1)], last, 5000 + 19_999, true)).toEqual([]);
    expect(nextPolls([key(1)], last, 5000 + 20_000, true)).toEqual([key(1).stationId]);
  });
  it("polls nothing while the page is hidden", () => {
    expect(nextPolls(keys, {}, 1000, false)).toEqual([]);
  });
  it("only the keys past their interval are due", () => {
    const last = { [key(1).stationId]: 1000, [key(2).stationId]: 90_000 };
    expect(nextPolls([key(1), key(2), key(3)], last, 100_000, true)).toEqual([key(1).stationId, key(3).stationId]);
  });
  it("a clock that went backwards never makes a key due early", () => {
    expect(nextPolls([key(1)], { [key(1).stationId]: 50_000 }, 40_000, true)).toEqual([]);
  });
});
describe("afterPoll (R2.1, R2.4)", () => {
  it("a 401 removes the key and reports unpaired", () => {
    expect(afterPoll(keys, key(2).stationId, "unauthorized")).toEqual({ keys: [key(1), key(3), key(4)], unpaired: true });
  });
  it("live, idle and a failed call keep the keys", () => {
    for (const result of ["live", "idle", "failed"] as const) expect(afterPoll(keys, key(2).stationId, result)).toEqual({ keys, unpaired: false });
  });
});
