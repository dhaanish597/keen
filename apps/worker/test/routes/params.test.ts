// Security S6: path parameters are parsed with zod before they reach SQL, a room name or a token check.
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { AppEnv } from "../../src/app.ts";
import { GuardianIdSchema, SessionIdSchema, TombstoneIdSchema, readParam } from "../../src/routes/params.ts";
describe("id schemas", () => {
  it.each([
    ["guardian", GuardianIdSchema, 12], ["tombstone", TombstoneIdSchema, 12], ["session", SessionIdSchema, 16],
  ] as const)("%s ids are exactly %i URL-safe characters", (_name, schema, length) => {
    expect(schema.safeParse("aZ09_-".repeat(4).slice(0, length)).success).toBe(true);
    expect(schema.safeParse("a".repeat(length - 1)).success).toBe(false);
    expect(schema.safeParse("a".repeat(length + 1)).success).toBe(false);
    for (const bad of ["", " ".repeat(length), "a".repeat(length - 1) + "'", "a".repeat(length - 1) + "\n", "é".repeat(length), "a".repeat(length - 1) + "\0"]) {
      expect(schema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });
});
describe("readParam", () => {
  const app = new Hono<AppEnv>();
  app.get("/g/:gid", (c) => {
    const gid = readParam(c, "gid", GuardianIdSchema);
    return gid.ok ? c.json({ ok: true, gid: gid.data }) : gid.res;
  });
  it("passes a valid value through", async () => {
    expect(await (await app.request("/g/abcDEF012345")).json()).toEqual({ ok: true, gid: "abcDEF012345" });
  });
  it("answers 400 { ok: false, error } for a bad value, and the error repeats nothing from the input", async () => {
    const res = await app.request("/g/%3Cscript%3Ealert(1)");
    expect(res.status).toBe(400);
    const body = (await res.json()) as { ok: boolean; error: string };
    expect(body.ok).toBe(false);
    expect(body.error).toMatch(/\S/);
    expect(JSON.stringify(body)).not.toContain("script");
  });
});
