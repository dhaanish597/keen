// A counter store admits a batch of limit checks all together or not at all. A refused batch counts
// nothing, so a request refused by the IP limit does not use up the session's minute.
export type LimitCheck = Readonly<{ key: string; windowStart: number; limit: number; expiresAt: number }>;
export interface CounterStore {
  // One boolean per check, in order. Either every check is admitted or every one is refused.
  tryConsume(checks: readonly LimitCheck[]): Promise<readonly boolean[]>;
}
