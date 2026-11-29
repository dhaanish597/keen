// What the Graveyard routes need from the outside world, as ports. Tests pass fakes; `makeGraveyardDeps`
// builds the real ones from the Worker bindings. Secrets are read here, only from `env`, and never logged.
import { createD1CounterStore } from "../limits/d1-counter-store.ts";
import type { CounterStore } from "../limits/counter-store.ts";
import { randomId } from "../signing/ids.ts";
import { createTombstoneRepo, type TombstoneRepo } from "./repo.ts";
const MIN_KEY_CHARS = 16;
const TOMBSTONE_ID_CHARS = 12;
export type GraveyardDeps = Readonly<{
  repo: TombstoneRepo;
  counters: CounterStore;
  /** `LINK_HMAC_KEY`: verifies station tokens and keys the counters. */
  key: string;
  /** `GRAVEYARD_ADMIN_TOKEN`, or undefined when the Worker has none (the admin routes then answer 503). */
  adminToken: string | undefined;
  now: () => number;
  newId: () => string;
}>;
export type GraveyardDepsFactory = (env: Env) => GraveyardDeps;
export const makeGraveyardDeps: GraveyardDepsFactory = (env) => {
  if (typeof env.LINK_HMAC_KEY !== "string" || env.LINK_HMAC_KEY.length < MIN_KEY_CHARS) {
    throw new Error("LINK_HMAC_KEY is missing or too short"); // fail closed; the value is never in the message
  }
  return {
    repo: createTombstoneRepo(env.DB),
    counters: createD1CounterStore(env.DB),
    key: env.LINK_HMAC_KEY,
    adminToken: typeof env.GRAVEYARD_ADMIN_TOKEN === "string" ? env.GRAVEYARD_ADMIN_TOKEN : undefined,
    now: () => Date.now(),
    newId: () => randomId(TOMBSTONE_ID_CHARS),
  };
};
