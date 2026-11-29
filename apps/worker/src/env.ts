// `EnvSchema` (ops-hardening R6.3): the Worker's secrets and variables, parsed once per isolate.
// A route that needs a secret which is missing or too short answers 503 and logs the field name
// only; the value never appears in a message or a log line.
import { z } from "zod";
export const EnvSchema = z.object({
  LINK_HMAC_KEY: z.string().min(32).optional(),
  GROQ_API_KEY: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().min(16).optional(),
  APP_VERSION: z.string().max(32),
}).loose(); // bindings (DB, AI, ASSETS, SESSION_ROOM) are typed by wrangler and checked by presence
export type NeededSecret = "LINK_HMAC_KEY" | "TELEGRAM_BOT_TOKEN" | "TELEGRAM_WEBHOOK_SECRET";
export type ParsedEnv = Readonly<{ invalid: readonly string[] }>;
const cache = new WeakMap<object, ParsedEnv>();
/** Names (never values) of the fields that fail the schema. Cached per environment object. */
export function parseEnv(env: object): ParsedEnv {
  const known = cache.get(env);
  if (known !== undefined) return known;
  const result = EnvSchema.safeParse(env);
  const invalid = result.success ? [] : [...new Set(result.error.issues.map((issue) => String(issue.path[0] ?? "")))].filter((n) => n !== "");
  const parsed: ParsedEnv = Object.freeze({ invalid: Object.freeze(invalid) });
  cache.set(env, parsed);
  return parsed;
}
/** The needed secrets that are absent, empty or invalid, by name. */
export function missingSecrets(env: object, needs: readonly NeededSecret[]): readonly NeededSecret[] {
  const { invalid } = parseEnv(env);
  const bag = env as Readonly<Record<string, unknown>>;
  return needs.filter((name) => typeof bag[name] !== "string" || bag[name] === "" || invalid.includes(name));
}
