import { MAX_SECRET_CHARS } from "../private/store.ts";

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
