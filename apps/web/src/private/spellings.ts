import type { Secret } from "./store.ts";

/** Every spelling of the secret that the mask must hide: as typed, then Hindi, then Tamil. Blank and repeated ones are dropped. */
export function spellingsOf(secret: Secret): readonly string[] {
  if (!secret.has) return [];
  const all = [secret.word, secret.hindi, secret.tamil].flatMap((s) => (typeof s === "string" && s.trim() !== "" ? [s.trim()] : []));
  return [...new Set(all)];
}
