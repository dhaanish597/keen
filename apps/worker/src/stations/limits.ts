// Rate limits owned by the switchboard (R1.3, R3.1, R5.4, R7.5). Counters go through ai-signal-layer's
// CounterStore, keyed by an HMAC of the caller's address, never the address itself.
import { clientKey } from "../limits/client-key.ts";
import { type LimitSpec, buildCheck } from "../limits/policy.ts";
import type { Deps } from "./deps.ts";
const DAY = 86_400_000;
export const SWITCHBOARD_LIMITS = {
  stationsPerIpDay: { limit: 10, windowMs: DAY },
  codesPerStationDay: { limit: 10, windowMs: DAY },
  pairPerIpHour: { limit: 20, windowMs: 3_600_000 },
  sessionsPerIpDay: { limit: 20, windowMs: DAY },
} as const satisfies Record<string, LimitSpec>;
export async function clientOf(request: Request, deps: Deps): Promise<string> {
  return clientKey(request.headers.get("cf-connecting-ip") ?? "unknown", deps.key);
}
/** True when the call is within the limit and has been counted. */
export async function admit(deps: Deps, name: keyof typeof SWITCHBOARD_LIMITS, subject: string): Promise<boolean> {
  const check = buildCheck(`sb-${name}:${subject}`, SWITCHBOARD_LIMITS[name], deps.now());
  const [ok] = await deps.counters.tryConsume([check]);
  return ok === true;
}
