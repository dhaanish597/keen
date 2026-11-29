// Limits for the Graveyard (replay-graveyard 8.3, 9.2). Counters go through the shared CounterStore.
// A session counts under an HMAC of its ID, so D1 never holds the session ID; a caller counts under
// the HMAC of its address (`clientKey`), never the address itself.
import type { LimitCheck } from "../limits/counter-store.ts";
import { type LimitSpec, buildCheck } from "../limits/policy.ts";
import { macOf } from "../signing/hmac.ts";
const HOUR = 3_600_000;
const DAY = 86_400_000;
const SESSION_KEY_CHARS = 22;
export const GRAVEYARD_LIMITS = {
  // The whole life of a session: one tombstone per call.
  graveyardPerSession: { limit: 1, windowMs: null },
  graveyardPerClientDay: { limit: 5, windowMs: DAY },
  graveyardAdminPerClientHour: { limit: 60, windowMs: HOUR },
} as const satisfies Record<string, LimitSpec>;
export function sessionSubject(key: string, sessionId: string): Promise<string> {
  return macOf(key, `grave:${sessionId}`, SESSION_KEY_CHARS);
}
/** Both checks are admitted together or neither counts. */
export function submitChecks(sessionSubjectKey: string, client: string, now: number): readonly LimitCheck[] {
  return [
    buildCheck(`grave-sess:${sessionSubjectKey}`, GRAVEYARD_LIMITS.graveyardPerSession, now),
    buildCheck(`grave-day:${client}`, GRAVEYARD_LIMITS.graveyardPerClientDay, now),
  ];
}
export function adminCheck(client: string, now: number): LimitCheck {
  return buildCheck(`grave-admin:${client}`, GRAVEYARD_LIMITS.graveyardAdminPerClientHour, now);
}
