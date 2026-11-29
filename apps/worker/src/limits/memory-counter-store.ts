// In-memory counters for tests. Same contract as the D1 store: all checks or none.
import type { CounterStore, LimitCheck } from "./counter-store.ts";
export function createMemoryCounterStore(): CounterStore {
  const counts = new Map<string, number>();
  const idOf = (c: LimitCheck): string => `${c.key}\u0000${c.windowStart}`;
  return {
    async tryConsume(checks) {
      const pending = new Map<string, number>();
      const admitted = checks.every((c) => {
        const id = idOf(c);
        const next = (pending.get(id) ?? counts.get(id) ?? 0) + 1;
        pending.set(id, next);
        return c.limit > 0 && next <= c.limit;
      });
      if (admitted) for (const [id, n] of pending) counts.set(id, n);
      return checks.map(() => admitted);
    },
  };
}
