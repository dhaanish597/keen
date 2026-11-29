import { describe, expect, it } from "vitest";
import { createD1CounterStore } from "../../src/limits/d1-counter-store.ts";
import { createMemoryCounterStore } from "../../src/limits/memory-counter-store.ts";
import type { CounterStore, LimitCheck } from "../../src/limits/counter-store.ts";
import { migratedD1 } from "../support/sqlite-d1.ts";
const check = (over: Partial<LimitCheck> = {}): LimitCheck => ({ key: "k", windowStart: 1000, limit: 3, expiresAt: 5000, ...over });
const factories: readonly (readonly [string, () => Promise<{ store: CounterStore; count?: (k: string, w: number) => number | null }>])[] = [
  ["memory", async () => ({ store: createMemoryCounterStore() })],
  [
    "d1",
    async () => {
      const { db, raw } = await migratedD1();
      const count = (k: string, w: number): number | null => {
        const row = raw.prepare("SELECT count FROM rate_limits WHERE key = ?1 AND window_start = ?2").get(k, w);
        return row === undefined ? null : Number(row["count"]);
      };
      return { store: createD1CounterStore(db), count };
    },
  ],
];
describe.each(factories)("CounterStore (%s)", (_name, make) => {
  it("R6.5 admits up to the limit and refuses after", async () => {
    const { store } = await make();
    const results = [];
    for (let i = 0; i < 5; i += 1) results.push((await store.tryConsume([check()]))[0]);
    expect(results).toEqual([true, true, true, false, false]);
  });
  it("R6.1 keeps windows and keys apart", async () => {
    const { store } = await make();
    for (let i = 0; i < 3; i += 1) await store.tryConsume([check()]);
    expect(await store.tryConsume([check({ windowStart: 2000 })])).toEqual([true]);
    expect(await store.tryConsume([check({ key: "other" })])).toEqual([true]);
    expect(await store.tryConsume([check()])).toEqual([false]);
  });
  it("R6.5 refuses every check in a batch when one is full, and counts none of them", async () => {
    const { store, count } = await make();
    for (let i = 0; i < 3; i += 1) await store.tryConsume([check({ key: "full" })]);
    const refused = await store.tryConsume([check({ key: "fresh" }), check({ key: "full" })]);
    expect(refused).toEqual([false, false]);
    if (count) expect(count("fresh", 1000)).toBeNull();
    expect(await store.tryConsume([check({ key: "fresh" })])).toEqual([true]);
  });
  it("admits a whole batch when every check has room", async () => {
    const { store } = await make();
    expect(await store.tryConsume([check({ key: "a" }), check({ key: "b" })])).toEqual([true, true]);
  });
  it("R6.5 a limit of 0 or less admits nothing", async () => {
    const { store } = await make();
    expect(await store.tryConsume([check({ limit: 0 })])).toEqual([false]);
    expect(await store.tryConsume([check({ limit: -4 })])).toEqual([false]);
  });
  it("an empty batch admits nothing and does nothing", async () => {
    const { store } = await make();
    expect(await store.tryConsume([])).toEqual([]);
  });
  it("R6.5 concurrent callers never exceed the limit", async () => {
    const { store } = await make();
    const results = await Promise.all(Array.from({ length: 20 }, () => store.tryConsume([check({ limit: 5 })])));
    expect(results.filter((r) => r[0] === true)).toHaveLength(5);
  });
});
describe("D1 counter store SQL", () => {
  it("R6.4 the stored count never goes past the limit, and expires_at is set once on creation", async () => {
    const { db, raw } = await migratedD1();
    const store = createD1CounterStore(db);
    await store.tryConsume([check({ expiresAt: 5000 })]);
    for (let i = 0; i < 6; i += 1) await store.tryConsume([check({ expiresAt: 9999 })]);
    const row = raw.prepare("SELECT count, expires_at FROM rate_limits WHERE key = 'k'").get();
    expect(row).toEqual({ count: 3, expires_at: 5000 });
  });
  it("R6.6 a database error is thrown to the caller, not swallowed", async () => {
    const { db, raw } = await migratedD1();
    raw.exec("DROP TABLE rate_limits");
    await expect(createD1CounterStore(db).tryConsume([check()])).rejects.toThrow();
  });
});
