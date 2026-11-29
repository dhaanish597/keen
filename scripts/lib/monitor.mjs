// The daily monitor (ops-hardening 6.1, R9). It checks the judge path of a deployed Keen with no
// secret: health, the page and its CSP, a demo session, and three analyze calls with that session's
// own token. Tokens are masked with ::add-mask:: the moment they arrive and are never printed.
// Output holds step names, HTTP statuses, providers and latencies, nothing else.
const WINDOW_SIZES = Object.freeze([1, 2, 3]);
const TIMEOUT_MS = 15_000;
const squash = (text) => text.replace(/\s+/g, " ").trim();

async function call(deps, base, path, init = {}) {
  try {
    const res = await deps.fetch(new URL(path, base), { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    return { res };
  } catch (error) {
    return { failure: `request failed (${error?.name ?? "Error"})` };
  }
}
const fail = (detail, status = null) => ({ ok: false, status, detail });
const pass = (detail, status = 200, extra = {}) => ({ ok: true, status, detail, ...extra });

async function checkHealth(deps, base) {
  const r = await call(deps, base, "/api/health");
  if (r.failure) return fail(r.failure);
  const body = await r.res.json().catch(() => null);
  if (r.res.status !== 200) return fail("unexpected status", r.res.status);
  return deps.schemas.HealthResponseSchema.safeParse(body).success ? pass("shape ok") : fail("response shape not accepted", 200);
}

async function checkPage(deps, base) {
  const r = await call(deps, base, "/");
  if (r.failure) return fail(r.failure);
  const { res } = r;
  if (res.status !== 200) return fail("unexpected status", res.status);
  if (!(res.headers.get("content-type") ?? "").toLowerCase().startsWith("text/html")) return fail("not html", 200);
  const csp = res.headers.get("content-security-policy");
  if (csp === null) return fail("no Content-Security-Policy", 200);
  return squash(csp) === squash(deps.expectedCsp) ? pass("html with the expected CSP") : fail("CSP differs from apps/web/public/_headers", 200);
}

function maskAll(deps, body) {
  if (!deps.actions) return;
  const values = new Set();
  for (const key of ["stationToken", "guardianToken", "demoGuardianUrl"]) if (typeof body?.[key] === "string") values.add(body[key]);
  const fragment = /#t=([^&\s]+)/.exec(body?.demoGuardianUrl ?? "")?.[1];
  if (fragment) values.add(fragment);
  for (const value of values) deps.out(`::add-mask::${value}`);
}

async function createSession(deps, base) {
  const r = await call(deps, base, "/api/sessions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "demo", lang: "en" }) });
  if (r.failure) return fail(r.failure);
  const body = await r.res.json().catch(() => null);
  maskAll(deps, body);
  if (r.res.status !== 200) return fail("unexpected status", r.res.status);
  if (typeof body?.stationToken !== "string" || body.stationToken === "") return fail("no station token in the answer", 200);
  return pass("demo session created", 200, { token: body.stationToken });
}

async function analyzeOnce(deps, base, token, size) {
  const payload = { lang: deps.window.lang, window: deps.window.window.slice(0, size) };
  const r = await call(deps, base, "/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  if (r.failure) return fail(r.failure);
  const body = await r.res.json().catch(() => null);
  if (r.res.status !== 200) return fail("unexpected status", r.res.status);
  const parsed = deps.schemas.AnalyzeResponseSchema.safeParse(body);
  if (!parsed.success || parsed.data.ok !== true) return fail("response shape not accepted", 200);
  const { provider, model, degraded, latencyMs } = parsed.data;
  return pass(`${provider} ${model} ${latencyMs} ms${degraded ? " degraded" : ""}`, 200, { provider, degraded, latencyMs });
}

const label = (r) => (r.ok ? (r.degraded ? "ok (degraded)" : "ok") : "FAILED");
function line(name, r) {
  return `${name}: ${label(r)}${r.status ? ` (HTTP ${r.status})` : ""} ${r.detail}`.trim();
}
const SKIPPED = { ok: false, skipped: true, status: null, detail: "skipped: no session" };
function summaryTable(rows) {
  const body = rows.map(([name, r]) => `| ${name} | ${r.skipped ? "skipped" : label(r)} | ${r.status ?? ""} | ${r.detail} |`);
  return ["### Keen monitor", "", "| Step | Result | HTTP | Detail |", "|---|---|---|---|", ...body, ""].join("\n");
}

/** Returns the process exit code: 0 pass (degraded counts as a pass), 1 a check failed, 2 bad arguments. */
export async function runMonitor(argv, deps) {
  const at = argv.indexOf("--base");
  let base;
  try {
    base = new URL(at >= 0 ? (argv[at + 1] ?? "") : "");
  } catch {
    deps.err("usage: monitor --base https://<host>");
    return 2;
  }
  if (!["http:", "https:"].includes(base.protocol)) {
    deps.err("monitor: the base must be an http(s) URL");
    return 2;
  }
  const rows = [];
  const record = (name, r) => { rows.push([name, r]); deps.out(line(name, r)); return r; };
  record("health", await checkHealth(deps, base));
  record("page", await checkPage(deps, base));
  const session = record("session", await createSession(deps, base));
  for (const size of WINDOW_SIZES) {
    const name = `analyze ${size}`;
    if (session.ok) record(name, await analyzeOnce(deps, base, session.token, size));
    else rows.push([name, SKIPPED]);
  }
  deps.summary(summaryTable(rows));
  return rows.every(([, r]) => r.ok) ? 0 : 1;
}
