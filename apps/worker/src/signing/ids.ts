// Random identifiers drawn from [A-Za-z0-9_-]: 64 symbols, so six random bits map to one symbol
// with no modulo bias.
export const ID_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
export function randomId(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let id = "";
  for (const byte of bytes) id += ID_ALPHABET.charAt(byte & 63);
  return id;
}
export const newStationId = (): string => randomId(16);
export const newGuardianId = (): string => randomId(12);
export const newSessionId = (): string => randomId(16);
export const newNonce = (): string => randomId(10);
export const newAlertId = (): string => randomId(12);
