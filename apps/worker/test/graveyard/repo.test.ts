import type { Tombstone } from "@keen/engine";
import { beforeEach, describe, expect, it } from "vitest";
import { createTombstoneRepo } from "../../src/graveyard/repo.ts";
import type { TombstoneRepo } from "../../src/graveyard/repo.ts";
import { migratedD1 } from "../switchboard/helpers/sqlite-d1.ts";

type Fake = Awaited<ReturnType<typeof migratedD1>>;
let fake: Fake;
let bad: string[];
let repo: TombstoneRepo;
beforeEach(async () => {
  fake = await migratedD1();
  bad = [];
  repo = createTombstoneRepo(fake.db, { onBadRow: (id) => bad.push(id) });
});

const id = (n: number): string => `row${String(n).padStart(9, "0")}`;
const row = (n: number, over: Partial<Tombstone> = {}): Tombstone => ({
  id: id(n), status: "pending", family: "bank_kyc", maxStage: 5, trail: [1, 3, 5],
  explanation: ["explain.signal.payment_demand"], lang: "en", day: "2026-11-29", source: "live", approvedDay: null, ...over,
});

describe("insert, approve and reject (replay-graveyard 8.1, 9.1)", () => {
  it("stores a pending row and lists it as pending, not as approved", async () => {
    await repo.insert(row(1));
    expect(await repo.listPending(50)).toEqual([row(1)]);
    expect((await repo.listApproved(null, 20)).tombstones).toEqual([]);
  });
  it("round-trips every field, including trail order and explanation order", async () => {
    const odd = row(2, { trail: [4, 1, 3, 5], explanation: ["explain.signal.urgency_threat", "explain.combo.authority_payment"], family: "unknown", lang: "ta", source: "replay" });
    await repo.insert(odd);
    expect(await repo.listPending(50)).toEqual([odd]);
  });
  it("approve moves a pending row to the public list with the approval day", async () => {
    await repo.insert(row(1));
    expect(await repo.approve(id(1), "2026-11-30")).toBe(true);
    expect(await repo.listPending(50)).toEqual([]);
    expect((await repo.listApproved(null, 20)).tombstones).toEqual([row(1, { status: "approved", approvedDay: "2026-11-30" })]);
  });
  it("approve is false for a missing id and for a row already approved, and changes nothing", async () => {
    await repo.insert(row(1));
    expect(await repo.approve("nope00000000", "2026-11-30")).toBe(false);
    expect(await repo.approve(id(1), "2026-11-30")).toBe(true);
    expect(await repo.approve(id(1), "2026-12-05")).toBe(false);
    expect((await repo.listApproved(null, 20)).tombstones[0]?.approvedDay).toBe("2026-11-30");
  });
  it("reject deletes a pending row and an approved one, and is false for a missing id", async () => {
    await repo.insert(row(1));
    await repo.insert(row(2));
    await repo.approve(id(2), "2026-11-30");
    expect(await repo.reject(id(1))).toBe(true);
    expect(await repo.reject(id(2))).toBe(true);
    expect(await repo.reject(id(2))).toBe(false);
    expect(await repo.listPending(50)).toEqual([]);
    expect((await repo.listApproved(null, 20)).tombstones).toEqual([]);
  });
  it("insert refuses an approved row (a submission is always pending)", async () => {
    await expect(repo.insert(row(1, { status: "approved", approvedDay: "2026-11-30" }))).rejects.toThrow();
  });
  it("listPending is oldest day first and respects its limit", async () => {
    await repo.insert(row(1, { day: "2026-11-29" }));
    await repo.insert(row(2, { day: "2026-11-28" }));
    await repo.insert(row(3, { day: "2026-11-30" }));
    expect((await repo.listPending(2)).map((r) => r.id)).toEqual([id(2), id(1)]);
  });
});

describe("the public list pages by approval day and id", () => {
  async function seed(count: number): Promise<void> {
    for (let n = 1; n <= count; n += 1) {
      await repo.insert(row(n));
      await repo.approve(id(n), n % 2 === 0 ? "2026-11-30" : "2026-12-01");
    }
  }
  it("is newest approval day first, then id descending", async () => {
    await seed(4);
    const page = await repo.listApproved(null, 20);
    expect(page.tombstones.map((r) => r.id)).toEqual([id(3), id(1), id(4), id(2)]);
    expect(page.nextCursor).toBeNull();
  });
  it("returns a cursor when there is more, and the next page continues with no gap or repeat", async () => {
    await seed(5);
    const first = await repo.listApproved(null, 2);
    expect(first.tombstones).toHaveLength(2);
    expect(first.nextCursor).toBe(`${first.tombstones[1]?.approvedDay}.${first.tombstones[1]?.id}`);
    const second = await repo.listApproved(first.nextCursor, 2);
    const third = await repo.listApproved(second.nextCursor, 2);
    const all = [...first.tombstones, ...second.tombstones, ...third.tombstones].map((r) => r.id);
    expect(all).toEqual((await repo.listApproved(null, 20)).tombstones.map((r) => r.id));
    expect(new Set(all).size).toBe(5);
    expect(third.nextCursor).toBeNull();
  });
  it("gives no cursor when the last page is exactly full", async () => {
    await seed(4);
    const page = await repo.listApproved(null, 4);
    expect(page.tombstones).toHaveLength(4);
    expect(page.nextCursor).toBeNull();
  });
  it("treats a cursor as data, never as SQL", async () => {
    await seed(2);
    const page = await repo.listApproved("2026-12-01.x' OR '1'='1", 20);
    expect(page.tombstones.length).toBeLessThanOrEqual(2);
  });
});

describe("rows are reparsed on the way out", () => {
  it("skips a row that fails the schema and reports its id only", async () => {
    await repo.insert(row(1));
    await repo.insert(row(2));
    fake.raw.exec(`UPDATE tombstones SET trail = '5,1' WHERE id = '${id(1)}'`); // still valid: a trail may be in any order
    fake.raw.exec(`UPDATE tombstones SET trail = '1,1,5' WHERE id = '${id(2)}'`); // a repeated stage
    expect(await repo.listPending(50)).toEqual([row(1, { trail: [5, 1] })]);
    expect(bad).toEqual([id(2)]);
  });
  it("skips an unparseable explanation and a bad trail token", async () => {
    await repo.insert(row(1));
    await repo.insert(row(2));
    fake.raw.exec(`UPDATE tombstones SET explanation = 'not json' WHERE id = '${id(1)}'`);
    fake.raw.exec(`UPDATE tombstones SET trail = 'a,b' WHERE id = '${id(2)}'`);
    expect(await repo.listPending(50)).toEqual([]);
    expect(bad.sort()).toEqual([id(1), id(2)]);
  });
  it("never reports row content, only the id", async () => {
    await repo.insert(row(1));
    fake.raw.exec(`UPDATE tombstones SET explanation = '["secret words here"]' WHERE id = '${id(1)}'`);
    await repo.listPending(50);
    expect(JSON.stringify(bad)).not.toContain("secret");
  });
});

describe("deletePendingBefore (replay-graveyard 8.4)", () => {
  it("deletes pending rows from days before the cutoff and keeps the rest", async () => {
    await repo.insert(row(1, { day: "2026-10-01" }));
    await repo.insert(row(2, { day: "2026-10-30" }));
    await repo.insert(row(3, { day: "2026-10-30" }));
    await repo.approve(id(3), "2026-11-01");
    expect(await repo.deletePendingBefore("2026-10-30")).toBe(1);
    expect((await repo.listPending(50)).map((r) => r.id)).toEqual([id(2)]);
    expect((await repo.listApproved(null, 20)).tombstones.map((r) => r.id)).toEqual([id(3)]);
  });
  it("keeps an approved row however old its call day is", async () => {
    await repo.insert(row(1, { day: "2020-01-01" }));
    await repo.approve(id(1), "2026-11-01");
    expect(await repo.deletePendingBefore("2026-11-29")).toBe(0);
    expect((await repo.listApproved(null, 20)).tombstones).toHaveLength(1);
  });
});
