// Session tokens: "v2.<s|g>.<sid16>.<stationId16|demo>.<gid12|_>.<exp base36 s>.<mac>".
// The MAC covers "keen-token|v2|<sid>|<room>|<role>|<gid>|<exp>", so no other signed kind
// (station credential, guardian key, pairing code) can pass as a token. A token travels only in
// Sec-WebSocket-Protocol, Authorization: Bearer or a URL fragment, never in a query string.
import { macOf, verifyMac } from "./hmac.ts";
export type Role = "station" | "guardian";
export type TokenClaims = Readonly<{
  sessionId: string;
  stationId: string | null;
  role: Role;
  gid: string | null;
  exp: number; // seconds since the epoch
}>;
const ID16 = /^[A-Za-z0-9_-]{16}$/;
const ID12 = /^[A-Za-z0-9_-]{12}$/;
const EXP = /^[0-9a-z]{1,10}$/;
const MAC = /^[A-Za-z0-9_-]{43}$/;
const MAX_TOKEN_CHARS = 200;
const ROLE_CODE: Readonly<Record<Role, string>> = { station: "s", guardian: "g" };
function valid(claims: TokenClaims): boolean {
  const roleOk = claims.role === "guardian" ? claims.gid !== null && ID12.test(claims.gid) : claims.gid === null;
  const stationOk = claims.stationId === null || ID16.test(claims.stationId);
  return ID16.test(claims.sessionId) && roleOk && stationOk && Number.isSafeInteger(claims.exp) && claims.exp >= 0;
}
function payloadOf(claims: TokenClaims): string {
  const room = claims.stationId ?? "demo";
  return ["v2", ROLE_CODE[claims.role], claims.sessionId, room, claims.gid ?? "_", claims.exp.toString(36)].join(".");
}
function macMessage(claims: TokenClaims): string {
  const room = claims.stationId ?? "demo";
  return ["keen-token", "v2", claims.sessionId, room, claims.role, claims.gid ?? "_", claims.exp.toString(36)].join("|");
}
export async function signToken(claims: TokenClaims, key: string): Promise<string> {
  if (!valid(claims)) throw new Error("token claims are not valid");
  return `${payloadOf(claims)}.${await macOf(key, macMessage(claims))}`;
}
function parse(token: string): { claims: TokenClaims; mac: string } | null {
  if (token.length > MAX_TOKEN_CHARS) return null;
  const parts = token.split(".");
  const [version, role, sessionId, room, gid, exp, mac] = parts;
  if (parts.length !== 7 || version !== "v2" || !mac || !MAC.test(mac)) return null;
  if ((role !== "s" && role !== "g") || !sessionId || !room || !gid || !exp || !EXP.test(exp)) return null;
  const claims: TokenClaims = {
    sessionId,
    stationId: room === "demo" ? null : room,
    role: role === "s" ? "station" : "guardian",
    gid: gid === "_" ? null : gid,
    exp: Number.parseInt(exp, 36),
  };
  return valid(claims) ? { claims, mac } : null;
}
/** Claims when the token is genuine and `nowS` is before its expiry, otherwise null. */
export async function verifyToken(token: string, key: string, nowS: number): Promise<TokenClaims | null> {
  const parsed = parse(token);
  if (parsed === null || nowS >= parsed.claims.exp) return null;
  // The token must be in canonical form, so "A" for "a" in the expiry is not a second spelling.
  if (`${payloadOf(parsed.claims)}.${parsed.mac}` !== token) return null;
  return (await verifyMac(key, macMessage(parsed.claims), parsed.mac)) ? parsed.claims : null;
}
/** The Durable Object name: the station for a live call, the session for a demo. */
export function roomName(claims: Pick<TokenClaims, "sessionId" | "stationId">): string {
  return claims.stationId === null ? `demo:${claims.sessionId}` : `st:${claims.stationId}`;
}
