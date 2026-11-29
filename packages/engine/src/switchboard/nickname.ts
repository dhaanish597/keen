// Station nicknames (switchboard R1.2). The nickname is the one piece of free text that reaches
// a taar, so it must be short, plain and unable to carry a number or a link.
import { redact } from "../redaction/index.ts";
export const NICKNAME_MAX = 24;
// Letters, marks, digits, spaces, `.`, `'` and `-`.
const ALLOWED = /^[\p{L}\p{M}\p{N} .'-]+$/u;
/** Returns the cleaned nickname, or null when it breaks a rule. */
export function parseNickname(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const name = input.normalize("NFC").trim();
  const length = [...name].length;
  if (length < 1 || length > NICKNAME_MAX) return null;
  if (!ALLOWED.test(name)) return null;
  return redact(name) === name ? name : null;
}
