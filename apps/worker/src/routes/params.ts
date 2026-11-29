// Path parameters get a zod schema before they reach SQL, a room name or a token check (security S6).
// Every Keen ID is a fixed-length run of URL-safe characters (see signing/ids.ts), so anything else
// is refused with the calm 400 envelope. The answer never repeats the rejected value.
import { z, type ZodType, type output } from "zod";
import { type Ctx, fail } from "../stations/http.ts";
const idOf = (length: number) => z.string().regex(new RegExp(`^[A-Za-z0-9_-]{${length}}$`));
/** `newGuardianId()` */
export const GuardianIdSchema = idOf(12);
/** The Graveyard's tombstone ID (`graveyard/deps.ts`) */
export const TombstoneIdSchema = idOf(12);
/** `newSessionId()` */
export const SessionIdSchema = idOf(16);
export type Param<T> = Readonly<{ ok: true; data: T } | { ok: false; res: Response }>;
export function readParam<S extends ZodType>(c: Ctx, name: string, schema: S): Param<output<S>> {
  const parsed = schema.safeParse(c.req.param(name));
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, res: fail(c, 400, "api.error.bad_request") };
}
