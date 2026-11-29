// ops-hardening 5.1 (R8.2): the predeploy gate, with a fake exec. Each refusal in order; the secret
// list output is never printed.
import { describe, expect, test } from "vitest";
import { REQUIRED_SECRETS, runPredeploy } from "../lib/predeploy.mjs";

const SECRET_VALUE = "super-secret-value-should-never-print";
const HEAD = "a".repeat(40);
const good = {
  "git rev-parse --abbrev-ref HEAD": { code: 0, stdout: "main\n" },
  "git status --porcelain": { code: 0, stdout: "" },
  "git rev-parse HEAD": { code: 0, stdout: `${HEAD}\n` },
  "git rev-parse origin/main": { code: 0, stdout: `${HEAD}\n` },
  "node scripts/check-locales.mjs": { code: 0, stdout: "check-locales: ok" },
  "wrangler secret list": { code: 0, stdout: JSON.stringify(REQUIRED_SECRETS.map((name) => ({ name, type: "secret_text", value: SECRET_VALUE }))) },
  "wrangler d1 migrations list keen --remote": { code: 0, stdout: "✅ No migrations to apply!" },
};
function rig(over = {}) {
  const table = { ...good, ...over };
  const ran = [];
  const lines = [];
  const exec = async (command, args) => {
    const key = [command, ...args].join(" ");
    ran.push(key);
    const hit = table[key];
    if (!hit) throw new Error(`unexpected command: ${key}`);
    return hit;
  };
  return { ran, lines, deps: { exec, out: (l) => lines.push(l), err: (l) => lines.push(l) }, text: () => lines.join("\n") };
}

describe("predeploy", () => {
  test("passes when every check passes, and runs them in order", async () => {
    const r = rig();
    expect(await runPredeploy(r.deps)).toBe(0);
    expect(r.ran).toEqual(Object.keys(good));
    expect(r.text()).not.toContain(SECRET_VALUE);
  });

  test("the required secrets are the four of the tech steering", () => {
    expect([...REQUIRED_SECRETS].sort()).toEqual(["GROQ_API_KEY", "LINK_HMAC_KEY", "TELEGRAM_BOT_TOKEN", "TELEGRAM_WEBHOOK_SECRET"]);
  });

  test.each([
    ["not on main", { "git rev-parse --abbrev-ref HEAD": { code: 0, stdout: "feature\n" } }, "main", 1],
    ["a dirty tree", { "git status --porcelain": { code: 0, stdout: " M apps/web/src/App.tsx\n" } }, "clean", 2],
    ["HEAD not pushed", { "git rev-parse origin/main": { code: 0, stdout: `${"b".repeat(40)}\n` } }, "pushed", 4],
    ["origin/main unknown", { "git rev-parse origin/main": { code: 128, stdout: "" } }, "pushed", 4],
    ["locales failing", { "node scripts/check-locales.mjs": { code: 1, stdout: "bad" } }, "check-locales", 5],
    ["a migration pending", { "wrangler d1 migrations list keen --remote": { code: 0, stdout: "│ 0005_x.sql │ ❌ │" } }, "migration", 7],
    ["migration list failing", { "wrangler d1 migrations list keen --remote": { code: 1, stdout: "" } }, "migration", 7],
  ])("refuses %s, before anything after it runs", async (_name, override, word, ranCount) => {
    const r = rig(override);
    expect(await runPredeploy(r.deps)).toBe(1);
    expect(r.text().toLowerCase()).toContain(word);
    expect(r.ran.length).toBeLessThanOrEqual(ranCount + 0);
    expect(r.ran.length).toBeGreaterThanOrEqual(1);
  });

  test("a missing secret is named, its siblings' values are not printed", async () => {
    const list = JSON.stringify(REQUIRED_SECRETS.filter((n) => n !== "TELEGRAM_BOT_TOKEN").map((name) => ({ name, type: "secret_text", value: SECRET_VALUE })));
    const r = rig({ "wrangler secret list": { code: 0, stdout: list } });
    expect(await runPredeploy(r.deps)).toBe(1);
    expect(r.text()).toContain("TELEGRAM_BOT_TOKEN");
    expect(r.text()).not.toContain(SECRET_VALUE);
    expect(r.ran).not.toContain("wrangler d1 migrations list keen --remote");
  });

  test("an unreadable secret list is a refusal that prints nothing from it", async () => {
    const r = rig({ "wrangler secret list": { code: 0, stdout: `not json ${SECRET_VALUE}` } });
    expect(await runPredeploy(r.deps)).toBe(1);
    expect(r.text()).not.toContain(SECRET_VALUE);
  });

  test("a failing secret list command prints nothing from its output", async () => {
    const r = rig({ "wrangler secret list": { code: 1, stdout: `Authentication error ${SECRET_VALUE}` } });
    expect(await runPredeploy(r.deps)).toBe(1);
    expect(r.text()).not.toContain(SECRET_VALUE);
  });

  test("an exec that throws is a refusal naming the check", async () => {
    const r = rig();
    r.deps.exec = async () => { throw new Error(`spawn failed ${SECRET_VALUE}`); };
    expect(await runPredeploy(r.deps)).toBe(1);
    expect(r.text()).not.toContain(SECRET_VALUE);
  });
});
