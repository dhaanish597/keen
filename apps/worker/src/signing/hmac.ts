// HMAC-SHA256 helpers over Web Crypto. Comparison goes through `crypto.subtle.verify`, never `===`.
const encoder = new TextEncoder();
const FULL_MAC_CHARS = 43; // 32 bytes in unpadded base64url
function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
async function importKey(secret: string, usage: "sign" | "verify"): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}
/** Unpadded base64url HMAC-SHA256 of `message`, cut to `length` characters (default: all 43). */
export async function macOf(secret: string, message: string, length: number = FULL_MAC_CHARS): Promise<string> {
  const key = await importKey(secret, "sign");
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return toBase64Url(new Uint8Array(mac)).slice(0, length);
}
/**
 * Equal strings give true, anything else false, with work that does not depend on where the
 * strings differ: both are MACed under a fresh random key and the MACs go through `verify`.
 */
export async function constantTimeEqual(actual: string, expected: string): Promise<boolean> {
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  const expectedMac = await crypto.subtle.sign("HMAC", key, encoder.encode(expected));
  return crypto.subtle.verify("HMAC", key, expectedMac, encoder.encode(actual));
}
/** True when `mac` is the MAC of `message` under `secret`. It must have exactly `length` characters. */
export async function verifyMac(
  secret: string,
  message: string,
  mac: string,
  length: number = FULL_MAC_CHARS,
): Promise<boolean> {
  if (mac.length !== length) return false;
  return constantTimeEqual(mac, await macOf(secret, message, length));
}
