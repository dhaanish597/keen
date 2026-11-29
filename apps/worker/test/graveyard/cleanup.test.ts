import type { Tombstone } from "@keen/engine";
import { describe, expect, it } from "vitest";
import { PENDING_TTL_DAYS, cleanupPendingTombstones } from "../../src/graveyard/cleanup.ts";
import { createTombstoneRepo } from "../../src/graveyard/repo.ts";
import { migratedD1 } from "../switchboard/helpers/sqlite-d1.ts";

const NOW = Date.parse("2026-12-15T10:00:00Z"); // 2026-12-15 in India
const row = (n: number, day: string): Tombstone => ({
  id: `row${String(n).padStart(9, "0")}`, status: "pending", family: "unknown", maxStage: 3, trail: [3],
  explanation: ["explain.signal.isolation_demand"], lang: "en", day, source: "live", approvedDay: null,
});

describe("cleanupPendingTombstones (replay-graveyard 8.4)", () => {
  it("keeps pending rows for 30 days", () => {
    expect(PENDING_TTL_DAYS).toBe(30);
  });
  it("deletes pending rows older than 30 days and keeps newer ones and approved ones", async () => {
    const { db } = await migratedD1();
    const repo = createTombstoneRepo(db);
    await repo.insert(row(1, "2026-11-14")); // 31 days old
    await repo.insert(row(2, "2026-11-15")); // exactly 30 days old: kept
    await repo.insert(row(3, "2026-12-14"));
    await repo.insert(row(4, "2026-10-01"));
    await repo.approve("row000000004", "2026-12-01"); // old call day but approved: kept
    expect(await cleanupPendingTombstones(db, NOW)).toBe(1);
    expect((await repo.listPending(50)).map((r) => r.id)).toEqual(["row000000002", "row000000003"]);
    expect((await repo.listApproved(null, 20)).tombstones.map((r) => r.id)).toEqual(["row000000004"]);
  });
  it("returns 0 when there is nothing to delete", async () => {
    const { db } = await migratedD1();
    expect(await cleanupPendingTombstones(db, NOW)).toBe(0);
  });
  it("counts the 30 days in India time", async () => {
    const { db } = await migratedD1();
    const repo = createTombstoneRepo(db);
    await repo.insert(row(1, "2026-11-14"));
    // 2026-12-14T19:00Z is already 15 December in India, so 14 November is 31 days back: deleted.
    expect(await cleanupPendingTombstones(db, Date.parse("2026-12-14T19:00:00Z"))).toBe(1);
  });
});
