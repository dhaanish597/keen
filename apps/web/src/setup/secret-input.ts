import { MAX_SECRET_CHARS, type Secret } from "../private/store.ts";
export type SecretCheck =
  | Readonly<{ ok: true; word: string }>
  | Readonly<{ ok: false; errorKey: "setup.secret.required" | "setup.secret.too_long" }>;
/** 1 to 32 characters after trimming, counted as characters and not as UTF-16 units. */
export function checkSecretWord(input: string): SecretCheck {
  const word = input.normalize("NFC").trim();
  if (word === "") return { ok: false, errorKey: "setup.secret.required" };
  if ([...word].length > MAX_SECRET_CHARS) return { ok: false, errorKey: "setup.secret.too_long" };
  return { ok: true, word };
}
export type SpellingsInput = Readonly<{ word: string; hindi: string; tamil: string }>;
export type SpellingsCheck = Readonly<{ ok: true; secret: Secret }> | Extract<SecretCheck, { ok: false }>;
/** The typed spelling is required; the Hindi and Tamil ones are optional, and left out when blank. */
export function checkSpellings(input: SpellingsInput): SpellingsCheck {
  const word = checkSecretWord(input.word);
  if (!word.ok) return word;
  const extra = (value: string): string | null | Extract<SecretCheck, { ok: false }> => {
    if (value.trim() === "") return null;
    const checked = checkSecretWord(value);
    return checked.ok ? checked.word : checked;
  };
  const hindi = extra(input.hindi);
  const tamil = extra(input.tamil);
  if (typeof hindi === "object" && hindi !== null) return hindi;
  if (typeof tamil === "object" && tamil !== null) return tamil;
  return { ok: true, secret: { has: true, word: word.word, ...(hindi === null ? {} : { hindi }), ...(tamil === null ? {} : { tamil }) } };
}
