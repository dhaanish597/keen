// Fresh clone check (ops-hardening 6.2, R10.1 and R10.2). It clones a repository into a new
// temporary folder, then runs install, typecheck, test and build there with no secrets in the
// environment, stops at the first failing step, writes a report and removes the folder.
// Reports hold step names, exit codes, durations and the last lines of a failing step. Nothing else.
import { join } from "node:path";

export const STEP_NAMES = Object.freeze(["clone", "head", "no-dev-vars", "install", "typecheck", "test", "build"]);
const SECRET_NAMES = new Set(["GROQ_API_KEY", "LINK_HMAC_KEY", "TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET", "GRAVEYARD_ADMIN_TOKEN", "GITHUB_TOKEN", "GH_TOKEN"]);
const SECRET_PREFIXES = Object.freeze(["KEEN_", "CLOUDFLARE_", "CF_", "WRANGLER_"]);
const TAIL_LINES = 20;
const TAIL_WIDTH = 300;
const USAGE = "Usage: node scripts/fresh-clone.mjs [--source <path-or-url>] [--report <file>] [--summary]";

export function scrubEnv(env) {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !SECRET_NAMES.has(name) && !SECRET_PREFIXES.some((p) => name.startsWith(p))));
}

export function buildSteps({ source, dir }) {
  const depth = /^https?:\/\//.test(source) ? ["--depth", "1"] : [];
  const inRepo = (name, cmd, args, extra = {}) => ({ name, cmd, args, cwd: dir, ...extra });
  return [
    { name: "clone", cmd: "git", args: ["clone", ...depth, source, dir], cwd: null },
    inRepo("head", "git", ["rev-parse", "--short", "HEAD"], { note: true }),
    { name: "no-dev-vars", cmd: null, args: [], cwd: dir, guard: "apps/worker/.dev.vars" },
    inRepo("install", "pnpm", ["install", "--frozen-lockfile"]),
    inRepo("typecheck", "pnpm", ["typecheck"]),
    inRepo("test", "pnpm", ["test"]),
    inRepo("build", "pnpm", ["build"]),
  ];
}

export function parseArgs(argv) {
  const out = { ok: true, source: null, report: null, summary: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--summary") out.summary = true;
    else if (arg === "--source" || arg === "--report") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) return { ok: false, error: `${arg} needs a value` };
      out[arg.slice(2)] = value;
      i += 1;
    } else return { ok: false, error: `unknown argument: ${arg}` };
  }
  return out;
}

async function runOne(step, deps, env) {
  const start = deps.now();
  try {
    if (step.guard !== undefined) {
      const present = await deps.exists(join(step.cwd, step.guard));
      const tail = present ? `${step.guard} exists in a fresh clone` : "";
      return { name: step.name, status: present ? "fail" : "pass", code: present ? 1 : 0, ms: deps.now() - start, note: "", tail };
    }
    const { code, output } = await deps.exec(step, env);
    const text = String(output ?? "");
    const note = step.note === true && code === 0 ? (text.trim().split("\n")[0] ?? "") : "";
    return { name: step.name, status: code === 0 ? "pass" : "fail", code, ms: deps.now() - start, note, tail: code === 0 ? "" : text };
  } catch (error) {
    return { name: step.name, status: "fail", code: 1, ms: deps.now() - start, note: "", tail: String(error?.message ?? error) };
  }
}

export async function runSteps(steps, deps) {
  const env = scrubEnv(deps.env);
  const results = [];
  let failed = false;
  for (const step of steps) {
    if (failed) results.push({ name: step.name, status: "skipped", code: null, ms: 0, note: "", tail: "" });
    else {
      const result = await runOne(step, deps, env);
      failed = result.status === "fail";
      results.push(result);
    }
  }
  return results;
}

const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
const clip = (line) => (line.length > TAIL_WIDTH ? line.slice(0, TAIL_WIDTH) : line);

function row(r) {
  if (r.status === "skipped") return `| ${r.name} | skipped | - | - |`;
  return `| ${r.name} | ${r.status === "pass" ? "PASS" : "FAIL"} | ${r.code} | ${seconds(r.ms)} |`;
}

export function renderReport({ date, source, results }) {
  const failure = results.find((r) => r.status === "fail");
  const head = results.find((r) => r.name === "head" && r.note !== "");
  const lines = [
    `# Fresh clone ${date.toISOString().slice(0, 10)}`,
    "",
    `Source: ${/^https?:\/\//.test(source) ? source : "the local repository (committed state)"}${head ? ` at \`${head.note}\`` : ""}. Environment: no KEEN_*, Keen secret, Cloudflare or GitHub token variables; no \`.dev.vars\`.`,
    "",
    "| Step | Result | Exit code | Duration |",
    "|---|---|---|---|",
    ...results.map(row),
    "",
    `Result: ${failure ? "FAIL" : "PASS"}`,
  ];
  if (failure && failure.tail.trim() !== "") {
    const tail = failure.tail.trim().split("\n").slice(-TAIL_LINES).map(clip);
    lines.push("", `Last lines of \`${failure.name}\`:`, "", "```", ...tail, "```");
  }
  return `${lines.join("\n")}\n`;
}

async function finish(parsed, deps, source, results) {
  const date = deps.date();
  const text = renderReport({ date, source, results });
  const path = parsed.report ?? join(deps.root, ".kiro", "reports", `fresh-clone-${date.toISOString().slice(0, 10)}.md`);
  await deps.writeReport(path, text);
  if (parsed.summary && deps.summary) deps.summary(text);
  for (const r of results) deps.out(`${r.status.padEnd(7)} ${r.name}${r.status === "skipped" ? "" : ` (${seconds(r.ms)})`}`);
  deps.out(`report: ${path}`);
  return results.some((r) => r.status === "fail") ? 1 : 0;
}

export async function runFreshClone(argv, deps) {
  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    deps.err(`${parsed.error}\n${USAGE}`);
    return 2;
  }
  const source = parsed.source ?? deps.root;
  const base = await deps.makeTempDir();
  try {
    const steps = buildSteps({ source, dir: join(base, "repo") });
    return await finish(parsed, deps, source, await runSteps(steps, deps));
  } finally {
    await deps.removeDir(base);
  }
}
