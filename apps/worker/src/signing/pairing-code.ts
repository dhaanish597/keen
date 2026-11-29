// Pairing codes: "S" + stationId(16) + nonce(10) + exp(7, base36 seconds) + mac(22) = 56 chars.
// The nonce is the primary key of the `pairing_codes` row; the MAC proves Keen issued the code.
import { macOf, verifyMac } from "./hmac.ts";
export const PAIRING_TTL_S = 30 * 60;
export type PairingClaims = Readonly<{ stationId: string; nonce: string; exp: number }>;
const ID16 = /^[A-Za-z0-9_-]{16}$/;
const ID10 = /^[A-Za-z0-9_-]{10}$/;
const EXP_CHARS = 7;
const MAC_CHARS = 22;
const CODE = /^S([A-Za-z0-9_-]{16})([A-Za-z0-9_-]{10})([0-9a-z]{7})([A-Za-z0-9_-]{22})$/;
const messageOf = (stationId: string, nonce: string, exp7: string): string =>
  `keen-pair|v1|${stationId}|${nonce}|${exp7}`;
export async function issuePairingCode(claims: PairingClaims, key: string): Promise<string> {
  const exp7 = claims.exp.toString(36).padStart(EXP_CHARS, "0");
  const shaped = ID16.test(claims.stationId) && ID10.test(claims.nonce) && Number.isSafeInteger(claims.exp);
  if (!shaped || claims.exp < 0 || exp7.length !== EXP_CHARS) throw new Error("pairing claims are not valid");
  const mac = await macOf(key, messageOf(claims.stationId, claims.nonce, exp7), MAC_CHARS);
  return `S${claims.stationId}${claims.nonce}${exp7}${mac}`;
}
/** Claims when the code is genuine and `nowS` is before its expiry, otherwise null. */
export async function readPairingCode(code: string, key: string, nowS: number): Promise<PairingClaims | null> {
  const match = CODE.exec(code);
  if (match === null) return null;
  const [, stationId = "", nonce = "", exp7 = "", mac = ""] = match;
  const exp = Number.parseInt(exp7, 36);
  if (nowS >= exp) return null;
  if (!(await verifyMac(key, messageOf(stationId, nonce, exp7), mac, MAC_CHARS))) return null;
  return { stationId, nonce, exp };
}
