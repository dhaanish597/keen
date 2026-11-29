import { createCooldown } from "../../src/ai/cooldown.ts";
import type { Cooldown } from "../../src/ai/cooldown.ts";
import type { CallBudget } from "../../src/ai/router.ts";
import type { CompletionResult, PromptMessage, ProviderClient, ProviderId } from "../../src/ai/types.ts";
// One scripted step: a result, a call that never settles, or a throw.
export type Step = CompletionResult | "hang" | "throw";
export type FakeProvider = ProviderClient & {
  readonly calls: { messages: readonly PromptMessage[]; signal: AbortSignal }[];
};
export function fakeProvider(id: ProviderId, steps: readonly Step[], model = `${id}-model`): FakeProvider {
  const calls: FakeProvider["calls"] = [];
  return {
    id,
    model,
    calls,
    async complete(messages, signal) {
      calls.push({ messages, signal });
      const step = steps[Math.min(calls.length - 1, steps.length - 1)] ?? ({ ok: false, kind: "network" } as const);
      if (step === "hang") return new Promise<CompletionResult>(() => {});
      if (step === "throw") throw new Error("provider exploded: caller text");
      return step;
    },
  };
}
export const text = (content: string): CompletionResult => ({ ok: true, text: content });
export const signalsJson = (...items: Record<string, unknown>[]): CompletionResult =>
  text(JSON.stringify({ signals: items }));
export function budget(limit: number): CallBudget & { readonly used: () => number } {
  let used = 0;
  return {
    async tryConsume() {
      if (used >= limit) return false;
      used += 1;
      return true;
    },
    used: () => used,
  };
}
export function fakeClock(start = 1_000_000, step = 7): () => number {
  let t = start;
  return () => {
    t += step;
    return t;
  };
}
export function testCooldown(): Cooldown & { readonly log: [ProviderId, number | undefined][] } {
  const inner = createCooldown();
  const log: [ProviderId, number | undefined][] = [];
  return {
    log,
    isCooling: inner.isCooling,
    coolFor(id, now, seconds) {
      log.push([id, seconds]);
      inner.coolFor(id, now, seconds);
    },
  };
}
