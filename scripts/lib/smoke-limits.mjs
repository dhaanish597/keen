// Local limit smoke (ops-hardening 4.3, R4.4): spends the demo-session limit against a local
// `wrangler dev` and checks that the 21st request is refused with the calm sentence. It refuses any
// base URL that is not local, because 21 sessions from the owner's address would use that address's
// whole day on production.
export const SESSION_LIMIT = 20;
export const DEFAULT_BASE = "http://localhost:8787";
const RATE_LIMITED = "Too many tries for now. Please wait a little and try again.";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isLocalBase(base) {
  try {
    const url = new URL(base);
    return url.protocol === "http:" && url.username === "" && url.password === "" && LOCAL_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

function parseArgs(argv) {
  let base = DEFAULT_BASE;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] !== "--base" || i + 1 >= argv.length) return null;
    base = argv[i + 1];
    i += 1;
  }
  return base;
}

async function createSession(deps, base) {
  try {
    const res = await deps.fetch(new URL("/api/sessions", base), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "demo", lang: "en" }),
    });
    const body = await res.json().catch(() => null);
    return { status: res.status, error: typeof body?.error === "string" ? body.error : "" };
  } catch (error) {
    // A fetch error message can quote the URL or a header: its name only.
    return { status: 0, error: error?.name ?? "Error" };
  }
}

/** Returns the process exit code: 0 pass, 1 check failed, 2 refused to run. */
export async function runSmokeLimits(argv, deps) {
  const base = parseArgs(argv);
  if (base === null) {
    deps.err("usage: smoke-limits [--base http://localhost:8787]");
    return 2;
  }
  if (!isLocalBase(base)) {
    deps.err("smoke-limits refuses to run: the base URL must be local (http://localhost or http://127.0.0.1). It spends a day of sessions.");
    return 2;
  }
  for (let n = 1; n <= SESSION_LIMIT; n += 1) {
    const r = await createSession(deps, base);
    if (r.status === 503) return fail(deps, "answered 503 (not ready): run pnpm secrets:sync and restart wrangler dev");
    if (r.status === 0) return fail(deps, `request failed (${r.error}): is wrangler dev running at ${base}?`);
    if (r.status !== 200) {
      return fail(deps, `session ${n} was refused (${r.status}); only ${n - 1} of ${SESSION_LIMIT} were admitted. Start from fresh local state: delete apps/worker/.wrangler/state and run wrangler dev again.`);
    }
  }
  const over = await createSession(deps, base);
  if (over.status !== 429) return fail(deps, `the 21st session answered ${over.status}, expected 429`);
  if (over.error !== RATE_LIMITED) return fail(deps, "the 21st session was refused with an unexpected sentence");
  deps.out(`smoke-limits: ok. ${SESSION_LIMIT} admitted, the 21st answered 429 with the calm sentence (${base}).`);
  return 0;
}

function fail(deps, message) {
  deps.err(`smoke-limits: FAILED: ${message}`);
  return 1;
}
