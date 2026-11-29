// The header set every API response carries (ops-hardening R1.6, R1.7). Static files get theirs
// from `apps/web/public/_headers`, because the Worker does not run for them.
import type { RoutePolicy } from "./routes.ts";
export const API_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cross-origin-resource-policy": "same-origin",
});
/**
 * Sets the API headers on `headers` in place, removes any CORS header and applies the cache rule.
 * Only a successful answer from a public-60 route may be cached; an error is always no-store.
 */
export function applyApiHeaders(headers: Headers, policy: RoutePolicy | null, status: number): void {
  for (const name of [...headers.keys()]) if (name.startsWith("access-control-")) headers.delete(name);
  for (const [name, value] of Object.entries(API_HEADERS)) headers.set(name, value);
  if (policy?.cache === "public-60" && status < 400) {
    if (!headers.has("cache-control")) headers.set("cache-control", "public, max-age=60");
  } else {
    headers.set("cache-control", "no-store");
  }
}
