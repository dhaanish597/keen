// The numbers behind the rate limits (requirements 6 and 9) and the helpers that turn them into checks.
import type { LimitCheck } from "./counter-store.ts";
export type LimitSpec = Readonly<{ limit: number; windowMs: number | null }>;
export const LIMITS = {
  analyzePerSessionMinute: { limit: 30, windowMs: 60_000 },
  analyzePerIpDay: { limit: 600, windowMs: 86_400_000 },
  // The whole life of a sessionId, not a UTC day: 00:00 UTC is 05:30 IST, inside the hours people take calls.
  modelCallsPerSession: { limit: 40, windowMs: null },
  // All sessions together, per UTC day. Groq's free tier allows 1,000 requests a day and Workers
  // AI about 250 calls on the free neurons; past this the answer is the on-device word list.
  modelCallsGlobalDay: { limit: 900, windowMs: 86_400_000 },
  labPerIpHour: { limit: 60, windowMs: 3_600_000 },
  seanceStatusPerIpHour: { limit: 30, windowMs: 3_600_000 },
} as const satisfies Record<string, LimitSpec>;
// A whole-session row is deleted by the daily cron this long after it was created (requirement 6.7).
export const SESSION_ROW_TTL_MS = 2 * 86_400_000;
// UTC floor of `now` to a multiple of the window; 0 for a whole-session counter.
export function windowStart(now: number, windowMs: number | null): number {
  return windowMs === null ? 0 : Math.floor(now / windowMs) * windowMs;
}
export function buildCheck(key: string, spec: LimitSpec, now: number): LimitCheck {
  const start = windowStart(now, spec.windowMs);
  const expiresAt = spec.windowMs === null ? now + SESSION_ROW_TTL_MS : start + spec.windowMs;
  return { key, windowStart: start, limit: spec.limit, expiresAt };
}
const SESSION_KEY_HEX_CHARS = 32; // 128 bits
/**
 * The name a session's counters carry in D1: SHA-256 of "rate-sess:" + the session ID, as 32 hex
 * characters. The ID is a random token, so no key is needed, and D1 never holds the ID (privacy L4).
 */
export async function sessionKey(sessionId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`rate-sess:${sessionId}`));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return hex.slice(0, SESSION_KEY_HEX_CHARS);
}
export function analyzeChecks(sessionKeyValue: string, client: string, now: number): readonly LimitCheck[] {
  return [
    buildCheck(`sess-min:${sessionKeyValue}`, LIMITS.analyzePerSessionMinute, now),
    buildCheck(`ip-day:${client}`, LIMITS.analyzePerIpDay, now),
  ];
}
export function modelCallCheck(sessionKeyValue: string, now: number): LimitCheck {
  return buildCheck(`calls:${sessionKeyValue}`, LIMITS.modelCallsPerSession, now);
}
/** The session budget and the global daily budget, consumed together (all or none). */
export function modelCallChecks(sessionKeyValue: string, now: number): readonly LimitCheck[] {
  return [modelCallCheck(sessionKeyValue, now), buildCheck("calls-day:all", LIMITS.modelCallsGlobalDay, now)];
}
export function labCheck(client: string, now: number): LimitCheck {
  return buildCheck(`lab-hr:${client}`, LIMITS.labPerIpHour, now);
}
export function seanceStatusCheck(client: string, now: number): LimitCheck {
  return buildCheck(`seance-hr:${client}`, LIMITS.seanceStatusPerIpHour, now);
}
