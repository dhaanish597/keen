// Per-isolate memory of providers that answered 429. It is a hint to skip a provider, not a
// guarantee: another isolate may still call Groq once, which is at most one wasted call a minute.
import { AI_CONFIG } from "./config.ts";
import type { ProviderId } from "./types.ts";
export interface Cooldown {
  isCooling(id: ProviderId, now: number): boolean;
  coolFor(id: ProviderId, now: number, seconds?: number): void;
}
function periodMs(seconds: number | undefined): number {
  const { defaultSeconds, maxSeconds } = AI_CONFIG.cooldown;
  const usable = seconds !== undefined && Number.isFinite(seconds) && seconds > 0 ? seconds : defaultSeconds;
  return Math.min(usable, maxSeconds) * 1000;
}
export function createCooldown(): Cooldown {
  const until = new Map<ProviderId, number>();
  return {
    isCooling: (id, now) => (until.get(id) ?? 0) > now,
    coolFor(id, now, seconds) {
      until.set(id, Math.max(until.get(id) ?? 0, now + periodMs(seconds)));
    },
  };
}
