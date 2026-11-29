import { NICKNAME_MAX, parseNickname } from "@keen/engine/switchboard";

export type NicknameCheck =
  | Readonly<{ ok: true; nickname: string }>
  | Readonly<{ ok: false; errorKey: "setup.nickname.required" | "setup.nickname.too_long" | "setup.nickname.invalid" }>;

/** The same rules the family service applies, so the answer is rarely refused after the fact. */
export function checkNickname(input: string): NicknameCheck {
  const trimmed = input.normalize("NFC").trim();
  if (trimmed === "") return { ok: false, errorKey: "setup.nickname.required" };
  if ([...trimmed].length > NICKNAME_MAX) return { ok: false, errorKey: "setup.nickname.too_long" };
  const nickname = parseNickname(trimmed);
  return nickname === null ? { ok: false, errorKey: "setup.nickname.invalid" } : { ok: true, nickname };
}
