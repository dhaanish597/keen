import { describe, expect } from "vitest";
import { createD1CounterStore } from "../../src/limits/d1-counter-store.ts";
import { createMemoryCounterStore } from "../../src/limits/memory-counter-store.ts";
import type { CounterStore, LimitCheck } from "../../src/limits/counter-store.ts";
import { fc, test } from "../../../../packages/engine/test/ai/fc.ts";
import { migratedD1 } from "../support/sqlite-d1.ts";
const RUNS = { numRuns: 120 };
// A key has one limit, as the policy gives (0 included: a limit of 0 admits nothing).
const LIMIT_OF: Readonly<Record<string, number>> = { a: 2, b: 3, c: 1, zero: 0, "session:1": 5 };
const check: fc.Arbitrary<LimitCheck> = fc
  .record({ key: fc.constantFrom(...Object.keys(LIMIT_OF)), windowStart: fc.constantFrom(0, 60_000, 120_000) })
  .map(({ key, windowStart }) => ({ key, windowStart, limit: LIMIT_OF[key] ?? 0, expiresAt: 10_000_000 }));
const calls = fc.array(fc.array(check, { minLength: 1, maxLength: 3 }), { minLength: 1, maxLength: 30 });
const idOf = (c: LimitCheck): string => `${c.key}|${c.windowStart}`;
const stores: readonly (readonly [string, () => Promise<CounterStore>])[] = [
  ["memory", async () => createMemoryCounterStore()],
  ["d1", async () => createD1CounterStore((await migratedD1()).db)],
];
// The contract: a batch is admitted when every check, counted in order, still fits its window.
function modelAdmits(batch: readonly LimitCheck[], admitted: ReadonlyMap<string, number>): boolean {
  const pending = new Map<string, number>();
  return batch.every((c) => {
    const next = (pending.get(idOf(c)) ?? admitted.get(idOf(c)) ?? 0) + 1;
    pending.set(idOf(c), next);
    return next <= c.limit;
  });
}
describe.each(stores)("P19 the rate limiter never admits more than the limit (%s)", (_name, make) => {
  test.prop([calls], RUNS)("P19 · R6.1-R6.3, R6.5 admitted calls per (key, window) never exceed the limit", async (batches) => {
    const store = await make();
    const admitted = new Map<string, number>();
    for (const batch of batches) {
      const results = await store.tryConsume(batch);
      if (results.every(Boolean)) for (const c of batch) admitted.set(idOf(c), (admitted.get(idOf(c)) ?? 0) + 1);
    }
    for (const batch of batches) for (const c of batch) expect(admitted.get(idOf(c)) ?? 0).toBeLessThanOrEqual(c.limit);
  });
  test.prop([calls], RUNS)("P19 · R6.5 a batch is refused only when a window is full or a sibling check failed", async (batches) => {
    const store = await make();
    const admitted = new Map<string, number>();
    for (const batch of batches) {
      const results = await store.tryConsume(batch);
      expect(results).toHaveLength(batch.length);
      expect(new Set(results).size).toBe(1); // all or nothing
      expect(results[0]).toBe(modelAdmits(batch, admitted));
      if (results[0] === true) for (const c of batch) admitted.set(idOf(c), (admitted.get(idOf(c)) ?? 0) + 1);
    }
  });
});
