import { z } from "zod";
/** What the station remembers about the keen across a reload: booleans only (the-keen 1.2, 3.5). */
export const KeenFlagsSchema = z.object({ fired: z.boolean(), closed: z.boolean() }).strict();
export type KeenFlags = z.infer<typeof KeenFlagsSchema>;
export const NO_KEEN: KeenFlags = { fired: false, closed: false };
/** The mourning card is open from the moment the keen fires until a 2 s hold closes it. */
export const keenCardOpen = (flags: KeenFlags): boolean => flags.fired && !flags.closed;
