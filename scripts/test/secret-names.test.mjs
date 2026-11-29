// Every secret name is listed in the Keychain helper, .dev.vars.example and the tech steering file,
// so a new secret cannot be added to one place and forgotten in the others.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SECRET_NAMES } from "../lib/keychain.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFileSync(resolve(ROOT, path), "utf8");

describe("secret names", () => {
  it("includes GRAVEYARD_ADMIN_TOKEN (replay-graveyard 9.3)", () => {
    expect(SECRET_NAMES).toContain("GRAVEYARD_ADMIN_TOKEN");
  });
  it("lists every name in .dev.vars.example", () => {
    const names = read("apps/worker/.dev.vars.example")
      .split("\n")
      .filter((line) => /^[A-Z_]+=/.test(line))
      .map((line) => line.split("=")[0]);
    expect([...names].sort()).toEqual([...SECRET_NAMES].sort());
  });
  it("lists every name in the tech steering secrets line", () => {
    const tech = read(".kiro/steering/tech.md");
    for (const name of SECRET_NAMES) expect(tech).toContain(`\`${name}\``);
  });
});
