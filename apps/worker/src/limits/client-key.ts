// A caller's address is never stored. Counters use HMAC-SHA256(LINK_HMAC_KEY, "rate-ip:" + ip),
// base64url, cut to 22 characters (128 bits). A plain hash would let anyone test every IPv4 address.
const BYTES = 16;
const encoder = new TextEncoder();
function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
export async function clientKey(ip: string, hmacKey: string): Promise<string> {
  if (hmacKey === "") throw new Error("clientKey needs a non-empty key");
  const key = await crypto.subtle.importKey("raw", encoder.encode(hmacKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(`rate-ip:${ip}`));
  return base64url(new Uint8Array(mac).slice(0, BYTES));
}
