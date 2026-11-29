// Generators for the P56 to P59 properties: a request to any route, with content markers in the
// path, query, headers and body, and sizes up to twice the route's body limit.
import { fc } from "../../../../packages/engine/test/ai/fc.ts";
import { ROUTE_POLICY } from "../../src/policy/routes.ts";
export const markerArb = fc.stringMatching(/^[a-f0-9]{12}$/).map((hex) => `kxmark${hex}`);
const FILL: Readonly<Record<string, string>> = { ":gid": "g", ":id": "Sess_0123456789a" };
const concrete = (path: string, marker: string): string =>
  path.split("/").map((s) => (s.startsWith(":") ? (s === ":id" ? FILL[s] ?? marker : marker) : s)).join("/");
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"] as const;
export type Sample = Readonly<{
  marker: string; method: (typeof METHODS)[number]; path: string; headers: Record<string, string>;
  body: string | null; withLength: boolean;
}>;
export const sampleArb: fc.Arbitrary<Sample> = markerArb.chain((marker) =>
  fc.record({
    method: fc.constantFrom(...METHODS),
    route: fc.constantFrom(...ROUTE_POLICY.map((p) => p.path), "/api/unknown", "/api/stations/me/extra", "/api/"),
    rawPath: fc.boolean(),
    query: fc.boolean(),
    origin: fc.constantFrom(null, "https://keen.test", "https://evil.example"),
    site: fc.constantFrom(null, "cross-site", "same-origin"),
    ctype: fc.constantFrom("application/json", "text/plain", "application/x-www-form-urlencoded"),
    sizeFactor: fc.double({ min: 0, max: 2.1, noNaN: true }),
    upgrade: fc.boolean(),
    withLength: fc.boolean(),
    bodyKind: fc.constantFrom("json", "broken", "marker"),
  }).map((r) => {
    const policy = ROUTE_POLICY.find((p) => p.path === r.route);
    const limit = policy?.bodyLimit ?? 4096;
    const size = Math.floor(limit * r.sizeFactor);
    const filler = "z".repeat(Math.max(0, size - marker.length - 20));
    const body = r.method === "GET" || r.method === "HEAD" || r.method === "OPTIONS" ? null
      : r.bodyKind === "json" ? JSON.stringify({ text: marker, pad: filler })
      : r.bodyKind === "broken" ? `{"text":"${marker}${filler}`
      : `${marker}${filler}`;
    const headers: Record<string, string> = {
      "content-type": r.ctype, "x-marker": marker, authorization: `Bearer ${marker}`,
      "cf-connecting-ip": "203.0.113.9", "sec-websocket-protocol": `keen.v1, keen.token.${marker}`,
      ...(r.origin !== null ? { origin: r.origin } : {}),
      ...(r.site !== null ? { "sec-fetch-site": r.site } : {}),
      ...(r.upgrade ? { upgrade: "websocket" } : {}),
    };
    const base = r.rawPath ? `/api/${marker}/${marker}` : concrete(r.route, marker);
    return { marker, method: r.method, path: `${base}${r.query ? `?role=${marker}&q=${marker}` : ""}`, headers, body, withLength: r.withLength };
  }));
export function toRequest(s: Sample): Request {
  const headers = { ...s.headers, ...(s.body !== null && s.withLength ? { "content-length": String(new TextEncoder().encode(s.body).byteLength) } : {}) };
  return new Request(`https://keen.test${s.path}`, { method: s.method, headers, body: s.body });
}
