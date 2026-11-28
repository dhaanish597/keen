import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";

const env = { APP_VERSION: "9.9.9" } as unknown as Env;

describe("worker base routes", () => {
  it("GET /api/health reports ok and the configured version", async () => {
    const res = await createApp().request("/api/health", {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, service: "keen", version: "9.9.9" });
  });

  it("unknown /api routes return a JSON 404", async () => {
    const res = await createApp().request("/api/nope", {}, env);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "Not found" });
  });
});
