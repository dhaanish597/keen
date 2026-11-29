// The deploy gate (ops-hardening 5.1, R8.2). `pnpm deploy` runs it first and stops at the first
// refusal. `exec(command, args)` is injected and returns { code, stdout }. Output of `wrangler
// secret list` and the migration list is read, never printed: only the check's name and the
// missing secret names are.
export const REQUIRED_SECRETS = Object.freeze(["LINK_HMAC_KEY", "GROQ_API_KEY", "TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET"]);

async function run(deps, command, args) {
  try {
    return await deps.exec(command, args);
  } catch {
    return { code: -1, stdout: "" };
  }
}

const first = (r) => r.stdout.trim().split("\n")[0]?.trim() ?? "";

async function onMain(deps) {
  const r = await run(deps, "git", ["rev-parse", "--abbrev-ref", "HEAD"]);
  return r.code === 0 && first(r) === "main" ? null : "the branch is not main";
}
async function cleanTree(deps) {
  const r = await run(deps, "git", ["status", "--porcelain"]);
  if (r.code !== 0) return "could not read the git status";
  return r.stdout.trim() === "" ? null : "the working tree is not clean (commit or stash first)";
}
async function pushed(deps) {
  const head = await run(deps, "git", ["rev-parse", "HEAD"]);
  const remote = await run(deps, "git", ["rev-parse", "origin/main"]);
  return head.code === 0 && remote.code === 0 && first(head) === first(remote) ? null : "HEAD is not pushed: it differs from origin/main";
}
async function locales(deps) {
  const r = await run(deps, "node", ["scripts/check-locales.mjs"]);
  return r.code === 0 ? null : "check-locales failed (run pnpm check-locales)";
}
async function secrets(deps) {
  const r = await run(deps, "wrangler", ["secret", "list"]);
  if (r.code !== 0) return "could not list the Worker's secret names (wrangler secret list failed)";
  let names;
  try {
    names = JSON.parse(r.stdout).map((entry) => entry.name);
  } catch {
    return "could not read the Worker's secret list";
  }
  const missing = REQUIRED_SECRETS.filter((name) => !names.includes(name));
  return missing.length === 0 ? null : `secret names missing on the Worker: ${missing.join(", ")} (pnpm secrets:push)`;
}
async function migrations(deps) {
  const r = await run(deps, "wrangler", ["d1", "migrations", "list", "keen", "--remote"]);
  if (r.code !== 0) return "could not list remote D1 migrations";
  return /No migrations to apply/i.test(r.stdout) ? null : "a D1 migration is pending (pnpm --filter @keen/worker run db:migrate:remote)";
}

const CHECKS = [["branch", onMain], ["clean tree", cleanTree], ["pushed", pushed], ["locales", locales], ["secrets", secrets], ["migrations", migrations]];

/** Returns 0 when deploy may go ahead, 1 at the first refusal. */
export async function runPredeploy(deps) {
  for (const [name, check] of CHECKS) {
    const refusal = await check(deps);
    if (refusal !== null) {
      deps.err(`predeploy refused (${name}): ${refusal}`);
      return 1;
    }
    deps.out(`predeploy: ${name} ok`);
  }
  return 0;
}
