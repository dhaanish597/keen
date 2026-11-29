// The Origin rule (ops-hardening R2), pure so it can be tested on its own. Browsers send `Origin`
// and `Sec-Fetch-Site` on cross-site requests; a request with neither is a non-browser client and
// is judged by its token alone. There are no cookies, so this is defence in depth.
export type OriginRule = "browser" | "ws" | "exempt";
export type OriginVerdict = "allow" | "deny";
const LOCAL_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1"]);
const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);
export type OriginInput = Readonly<{
  method: string;
  rule: OriginRule;
  origin: string | null;
  secFetchSite: string | null;
  /** The full URL of the request, used to decide what "our own origin" means. */
  requestUrl: string;
}>;
/** The Worker's own origin, or a localhost origin when the request host is also local (dev). */
export function isAllowedOrigin(origin: string, requestUrl: string): boolean {
  try {
    const own = new URL(requestUrl);
    const seen = new URL(origin);
    if (seen.origin === own.origin) return true;
    return LOCAL_HOSTS.has(seen.hostname) && LOCAL_HOSTS.has(own.hostname) && seen.protocol === own.protocol;
  } catch {
    return false;
  }
}
export function originVerdict(input: OriginInput): OriginVerdict {
  if (input.rule === "exempt") return "allow";
  if (input.rule === "ws") return input.origin !== null && isAllowedOrigin(input.origin, input.requestUrl) ? "allow" : "deny";
  if (SAFE_METHODS.has(input.method.toUpperCase())) return "allow";
  if (input.secFetchSite?.toLowerCase() === "cross-site") return "deny";
  if (input.origin !== null && !isAllowedOrigin(input.origin, input.requestUrl)) return "deny";
  return "allow";
}
