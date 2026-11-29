// Station credentials and guardian keys. Each MAC covers its own prefix, so a MAC issued for one
// kind never verifies as another (R2.3). A valid string is only half the check: the route also
// requires the D1 row, so deleting the row revokes it (D25).
import { macOf, verifyMac } from "./hmac.ts";
const ID16 = /^[A-Za-z0-9_-]{16}$/;
const ID12 = /^[A-Za-z0-9_-]{12}$/;
const MAC = /^[A-Za-z0-9_-]{43}$/;
const MAX_CHARS = 120;
const stationMessage = (stationId: string): string => `keen-station|v1|${stationId}`;
const guardianMessage = (stationId: string, gid: string): string => `keen-guardian|v1|${stationId}|${gid}`;
// station credential: "v1.sk.<stationId16>.<mac>"
export async function signStationCredential(stationId: string, key: string): Promise<string> {
  if (!ID16.test(stationId)) throw new Error("station id is not valid");
  return `v1.sk.${stationId}.${await macOf(key, stationMessage(stationId))}`;
}
export async function verifyStationCredential(value: string, key: string): Promise<{ stationId: string } | null> {
  if (value.length > MAX_CHARS) return null;
  const [version, kind, stationId, mac, ...rest] = value.split(".");
  if (version !== "v1" || kind !== "sk" || rest.length > 0 || !stationId || !mac) return null;
  if (!ID16.test(stationId) || !MAC.test(mac)) return null;
  return (await verifyMac(key, stationMessage(stationId), mac)) ? { stationId } : null;
}
// guardian key: "v1.gk.<stationId16>.<gid12>.<mac>"
export async function signGuardianKey(stationId: string, gid: string, key: string): Promise<string> {
  if (!ID16.test(stationId) || !ID12.test(gid)) throw new Error("guardian key parts are not valid");
  return `v1.gk.${stationId}.${gid}.${await macOf(key, guardianMessage(stationId, gid))}`;
}
export async function verifyGuardianKey(
  value: string,
  key: string,
): Promise<{ stationId: string; gid: string } | null> {
  if (value.length > MAX_CHARS) return null;
  const [version, kind, stationId, gid, mac, ...rest] = value.split(".");
  if (version !== "v1" || kind !== "gk" || rest.length > 0 || !stationId || !gid || !mac) return null;
  if (!ID16.test(stationId) || !ID12.test(gid) || !MAC.test(mac)) return null;
  return (await verifyMac(key, guardianMessage(stationId, gid), mac)) ? { stationId, gid } : null;
}
