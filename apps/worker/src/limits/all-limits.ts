// Every named limit in one table, so the route policy and the limit matrix test can refer to them
// by name. `LIMITS` (ai-signal-layer) and `SWITCHBOARD_LIMITS` (guardian-switchboard) stay where
// their owners defined them; this only joins them.
import { GRAVEYARD_LIMITS } from "../graveyard/limits.ts";
import { SWITCHBOARD_LIMITS } from "../stations/limits.ts";
import { LIMITS } from "./policy.ts";
export const ALL_LIMITS = { ...LIMITS, ...SWITCHBOARD_LIMITS, ...GRAVEYARD_LIMITS } as const;
export type LimitName = keyof typeof ALL_LIMITS;
