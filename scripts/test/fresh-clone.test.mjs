// ops-hardening 6.2 (R10.1, R10.2): the fresh-clone check stops on the first failing step, writes
// the report either way, removes its temp folder and gives the children no secrets.
import { describe, expect, test } from "vitest";
import { STEP_NAMES, buildSteps, parseArgs, renderReport, runFreshClone, runSteps, scrubEnv } from "../lib/fresh-clone.mjs";

const DIR = "/tmp/keen-fresh-x/repo";
const SOURCE = "https://github.com/example/keen";
const DATE = new Date("2026-11-29T10:00:00Z");

function rig({ failAt = null, devVars = false, code = 1, output = "boom" } = {}) {
  const ran = [];
  const files = new Map();
  const removed = [];
  const lines = [];
  let clock = 0;
  const deps = {
    env: { PATH: "/bin", HOME: "/home/x", KEEN_TOKEN: "s1", GROQ_API_KEY: "s2", LINK_HMAC_KEY: "s3", TELEGRAM_BOT_TOKEN: "s4", GITHUB_TOKEN: "s5", CLOUDFLARE_API_TOKEN: "s6" },
    now: () => (clock += 1000),
    date: () => DATE,
    makeTempDir: async () => "/tmp/keen-fresh-x",
    removeDir: async (dir) => { removed.push(dir); },
    exists: async (path) => devVars && path.endsWith(".dev.vars"),
    writeReport: async (path, text) => { files.set(path, text); },
    exec: async (step, env) => {
      ran.push({ name: step.name, env });
      if (step.name === "head") return { code: 0, output: "abc1234\n" };
      return step.name === failAt ? { code, output } : { code: 0, output: "ok" };
    },
    out: (l) => lines.push(l),
    err: (l) => lines.push(l),
  };
  return { deps, ran, files, removed, text: () => lines.join("\n") };
}

describe("buildSteps", () => {
  test("clone, head, the .dev.vars guard, install, typecheck, test, build in that order, the clone cwd is the temp repo", () => {
    const steps = buildSteps({ source: SOURCE, dir: DIR });
    expect(steps.map((s) => s.name)).toEqual([...STEP_NAMES]);
    expect(STEP_NAMES).toEqual(["clone", "head", "no-dev-vars", "install", "typecheck", "test", "build"]);
    expect(steps[0].args).toEqual(["clone", "--depth", "1", SOURCE, DIR]);
    expect(steps[3].args).toEqual(["install", "--frozen-lockfile"]);
    expect(steps[2].guard).toBe("apps/worker/.dev.vars");
    expect(steps.slice(1).every((s) => s.cwd === DIR)).toBe(true);
  });
  test("a local source is cloned in full, because --depth is ignored for plain paths", () => {
    expect(buildSteps({ source: "/work/keen", dir: DIR })[0].args).toEqual(["clone", "/work/keen", DIR]);
  });
});

describe("scrubEnv", () => {
  test("drops KEEN_*, Keen secret names, tokens and cloud credentials; keeps PATH and HOME", () => {
    const out = scrubEnv({ PATH: "/bin", HOME: "/h", KEEN_X: "1", GROQ_API_KEY: "a", LINK_HMAC_KEY: "b", TELEGRAM_WEBHOOK_SECRET: "c", GRAVEYARD_ADMIN_TOKEN: "d", CLOUDFLARE_API_TOKEN: "e", GITHUB_TOKEN: "f", GH_TOKEN: "g" });
    expect(Object.keys(out).sort()).toEqual(["HOME", "PATH"]);
  });
  test("does not mutate its input", () => {
    const input = Object.freeze({ PATH: "/bin", KEEN_X: "1" });
    expect(scrubEnv(input)).toEqual({ PATH: "/bin" });
  });
});

describe("parseArgs", () => {
  test("defaults, then --source and --report", () => {
    expect(parseArgs([])).toEqual({ ok: true, source: null, report: null, summary: false });
    expect(parseArgs(["--source", SOURCE, "--report", "r.md", "--summary"])).toEqual({ ok: true, source: SOURCE, report: "r.md", summary: true });
  });
  test.each([["--nope"], ["--source"], ["--report"], ["stray"]])("refuses %s", (...argv) => {
    expect(parseArgs(argv).ok).toBe(false);
  });
});

describe("runSteps", () => {
  test("stops at the first failing step and marks the rest skipped", async () => {
    const { deps, ran } = rig({ failAt: "typecheck" });
    const result = await runSteps(buildSteps({ source: SOURCE, dir: DIR }), deps);
    expect(ran.map((r) => r.name)).toEqual(["clone", "head", "install", "typecheck"]);
    expect(result.map((r) => r.status)).toEqual(["pass", "pass", "pass", "pass", "fail", "skipped", "skipped"]);
    expect(result[4].code).toBe(1);
  });
  test("records durations and the head note", async () => {
    const { deps } = rig();
    const result = await runSteps(buildSteps({ source: SOURCE, dir: DIR }), deps);
    expect(result.every((r) => r.status === "pass")).toBe(true);
    expect(result[1].note).toBe("abc1234");
    expect(result[0].ms).toBe(1000);
  });
  test("every child gets the scrubbed environment", async () => {
    const { deps, ran } = rig();
    await runSteps(buildSteps({ source: SOURCE, dir: DIR }), deps);
    for (const r of ran) expect(Object.keys(r.env).sort()).toEqual(["HOME", "PATH"]);
  });
  test("a thrown exec error is a failed step, not a crash", async () => {
    const { deps } = rig();
    const result = await runSteps(buildSteps({ source: SOURCE, dir: DIR }), { ...deps, exec: async () => { throw new Error("spawn pnpm ENOENT"); } });
    expect(result[0].status).toBe("fail");
    expect(result[0].tail).toContain("ENOENT");
  });
});

describe("renderReport", () => {
  const results = [
    { name: "clone", status: "pass", code: 0, ms: 1000, note: "", tail: "" },
    { name: "install", status: "fail", code: 1, ms: 2500, note: "", tail: "line a\nline b" },
    { name: "test", status: "skipped", code: null, ms: 0, note: "", tail: "" },
  ];
  test("has the date, source, a row per step and the failing tail; says FAIL", () => {
    const text = renderReport({ date: DATE, source: SOURCE, results });
    expect(text).toContain("# Fresh clone 2026-11-29");
    expect(text).toContain(SOURCE);
    expect(text).toContain("| install | FAIL | 1 | 2.5 s |");
    expect(text).toContain("| test | skipped | - | - |");
    expect(text).toContain("line b");
    expect(text).toMatch(/Result: FAIL/);
  });
  test("does not print a local path", () => {
    expect(renderReport({ date: DATE, source: "/Users/someone/keen", results: results.slice(0, 1) })).not.toContain("/Users/someone");
  });
  test("says PASS when every step passed", () => {
    const text = renderReport({ date: DATE, source: SOURCE, results: results.slice(0, 1) });
    expect(text).toMatch(/Result: PASS/);
    expect(text).not.toContain("```");
  });
  test("keeps only the last 20 lines of a failing tail, each at most 300 characters", () => {
    const tail = Array.from({ length: 50 }, (_, i) => `row${i} ${"x".repeat(400)}`).join("\n");
    const text = renderReport({ date: DATE, source: SOURCE, results: [{ ...results[1], tail }] });
    expect(text).toContain("row49");
    expect(text).not.toContain("row29 ");
    expect(text).not.toContain("x".repeat(301));
  });
});

describe("runFreshClone", () => {
  test("passes: exit 0, report written under .kiro/reports, temp dir removed", async () => {
    const { deps, files, removed } = rig();
    const code = await runFreshClone([], { ...deps, root: "/repo" });
    expect(code).toBe(0);
    expect([...files.keys()]).toEqual(["/repo/.kiro/reports/fresh-clone-2026-11-29.md"]);
    expect(removed).toEqual(["/tmp/keen-fresh-x"]);
  });
  test("a failing step: exit 1, report written, temp dir still removed", async () => {
    const { deps, files, removed, ran } = rig({ failAt: "test" });
    const code = await runFreshClone([], { ...deps, root: "/repo" });
    expect(code).toBe(1);
    expect(ran.map((r) => r.name)).not.toContain("build");
    expect([...files.values()][0]).toContain("Result: FAIL");
    expect(removed).toEqual(["/tmp/keen-fresh-x"]);
  });
  test("a .dev.vars in the clone fails the run before install", async () => {
    const { deps, ran, files } = rig({ devVars: true });
    const code = await runFreshClone([], { ...deps, root: "/repo" });
    expect(code).toBe(1);
    expect(ran.map((r) => r.name)).not.toContain("install");
    expect([...files.values()][0]).toContain("dev.vars");
  });
  test("--source and --report are honoured; the default source is the local repo root", async () => {
    const a = rig();
    await runFreshClone(["--source", SOURCE, "--report", "/out/r.md"], { ...a.deps, root: "/repo" });
    expect([...a.files.keys()]).toEqual(["/out/r.md"]);
    expect(a.ran[0].name).toBe("clone");
    const b = rig();
    const seen = [];
    await runFreshClone([], { ...b.deps, root: "/repo", exec: async (step, env) => { seen.push(step); return b.deps.exec(step, env); } });
    expect(seen[0].args).toContain("/repo");
  });
  test("bad arguments: exit 2, nothing cloned, nothing written", async () => {
    const { deps, ran, files } = rig();
    expect(await runFreshClone(["--wat"], { ...deps, root: "/repo" })).toBe(2);
    expect(ran).toEqual([]);
    expect(files.size).toBe(0);
  });
  test("secret values never reach the output", async () => {
    const { deps, text, files } = rig({ failAt: "build", output: "failed" });
    await runFreshClone([], { ...deps, root: "/repo" });
    for (const secret of ["s1", "s2", "s3", "s4", "s5", "s6"]) {
      expect(text()).not.toMatch(new RegExp(`\\b${secret}\\b`));
      expect([...files.values()][0]).not.toMatch(new RegExp(`\\b${secret}\\b`));
    }
  });
});
