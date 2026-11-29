// `ROUTE_POLICY` (ops-hardening R3): one row per registered route with its auth kind, Origin rule,
// body limit, rate limits (or a written exemption), cache rule and the secrets it needs. A test
// compares this table with `createApp().routes` both ways, so a new route cannot ship without a row.
import type { LimitName } from "../limits/all-limits.ts";
import type { NeededSecret } from "../env.ts";
import type { OriginRule } from "./origin.ts";
export type AuthKind = "none" | "station" | "station_credential" | "guardian" | "admin" | "telegram";
export type Exemption = Readonly<{ exempt: string }>;
export type RoutePolicy = Readonly<{
  method: "GET" | "POST" | "DELETE";
  /** Hono pattern, for example `/api/stations/me/guardians/:gid`. */
  path: string;
  auth: AuthKind;
  origin: OriginRule;
  /** Bytes. 0 means the route takes no body. */
  bodyLimit: number;
  limits: readonly LimitName[] | Exemption;
  cache: "no-store" | "public-60";
  needs: readonly NeededSecret[];
}>;
const KB = 1024;
const HMAC: readonly NeededSecret[] = ["LINK_HMAC_KEY"];
const gate = (what: string): Exemption => ({ exempt: `${what} is verified before any counter, D1 or room call, so an unauthenticated flood costs only CPU` });
const row = (r: Pick<RoutePolicy, "method" | "path" | "limits"> & Partial<RoutePolicy>): RoutePolicy =>
  ({ auth: "none", origin: "browser", bodyLimit: 0, cache: "no-store", needs: HMAC, ...r });
export const ROUTE_POLICY: readonly RoutePolicy[] = [
  row({ method: "GET", path: "/api/health", limits: { exempt: "the handler reads only env: no provider, D1 or room call" }, needs: [] }),
  row({ method: "POST", path: "/api/analyze", auth: "station", bodyLimit: 16 * KB, limits: ["analyzePerSessionMinute", "analyzePerIpDay", "modelCallsPerSession", "modelCallsGlobalDay"] }),
  row({ method: "GET", path: "/api/lab", limits: ["labPerIpHour"] }),
  row({ method: "POST", path: "/api/stations", bodyLimit: 2 * KB, limits: ["stationsPerIpDay"] }),
  row({ method: "GET", path: "/api/stations/me", auth: "station_credential", limits: gate("the station credential") }),
  row({ method: "POST", path: "/api/stations/me/pairing-codes", auth: "station_credential", limits: ["codesPerStationDay"] }),
  row({ method: "DELETE", path: "/api/stations/me/guardians/:gid", auth: "station_credential", limits: gate("the station credential") }),
  row({ method: "DELETE", path: "/api/stations/me", auth: "station_credential", limits: gate("the station credential") }),
  row({ method: "POST", path: "/api/pair", bodyLimit: 2 * KB, limits: ["pairPerIpHour"] }),
  row({ method: "GET", path: "/api/guardian/live", auth: "guardian", limits: gate("the guardian key") }),
  row({ method: "DELETE", path: "/api/guardian/me", auth: "guardian", limits: gate("the guardian key") }),
  row({ method: "GET", path: "/api/seance/status", auth: "guardian", limits: ["seanceStatusPerIpHour"] }),
  row({ method: "POST", path: "/api/sessions", bodyLimit: 2 * KB, limits: ["sessionsPerIpDay"] }),
  row({ method: "POST", path: "/api/graveyard", auth: "station", bodyLimit: 8 * KB, limits: ["graveyardPerSession", "graveyardPerClientDay"] }),
  row({
    method: "GET", path: "/api/graveyard", cache: "public-60",
    limits: { exempt: "one indexed read of approved tombstones, which hold keys and no caller content, cacheable for 300 s" },
  }),
  row({ method: "GET", path: "/api/graveyard/pending", auth: "admin", limits: ["graveyardAdminPerClientHour"] }),
  row({ method: "POST", path: "/api/graveyard/:id/approve", auth: "admin", limits: ["graveyardAdminPerClientHour"] }),
  row({ method: "POST", path: "/api/graveyard/:id/reject", auth: "admin", limits: ["graveyardAdminPerClientHour"] }),
  row({ method: "GET", path: "/ws/sessions/:id", auth: "guardian", origin: "ws", limits: gate("the session token") }),
  row({
    method: "POST", path: "/api/telegram/webhook", auth: "telegram", origin: "exempt", bodyLimit: 64 * KB,
    limits: gate("the webhook secret header"), needs: ["LINK_HMAC_KEY", "TELEGRAM_WEBHOOK_SECRET"],
  }),
];
const toPattern = (path: string): RegExp => new RegExp(`^${path.split("/").map((s) => (s.startsWith(":") ? "[^/]+" : s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("/")}$`);
const COMPILED = ROUTE_POLICY.map((policy) => ({ policy, pattern: toPattern(policy.path) }));
/** The policy for a request, or null. HEAD is treated as GET, as Hono does. */
export function matchPolicy(method: string, path: string): RoutePolicy | null {
  const wanted = method.toUpperCase() === "HEAD" ? "GET" : method.toUpperCase();
  return COMPILED.find((c) => c.policy.method === wanted && c.pattern.test(path))?.policy ?? null;
}
