import { afterEach, describe, expect, it, vi } from "vitest";
import { HealthResponseSchema } from "../src/ai/engine-ai.ts";
import { createApp } from "../src/app.ts";
const GROQ_SECRET = "gsk_super_secret_value_1234567890";
const env = (over: Record<string, unknown> = {}): Env =>
  ({ APP_VERSION: "9.9.9", GROQ_API_KEY: GROQ_SECRET, AI: { run: vi.fn() }, ...over }) as unknown as Env;
afterEach(() => vi.unstubAllGlobals());
describe("worker base routes", () => {
  it("GET /api/health keeps ok, service and version for the web app", async () => {
    const res = await createApp().request("/api/health", {}, env());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, service: "keen", version: "9.9.9" });
  });
  it("unknown /api routes return a JSON 404", async () => {
    const res = await createApp().request("/api/nope", {}, env());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: "Not found" });
  });
});
describe("GET /api/health providers", () => {
  const get = async (e: Env) => (await createApp().request("/api/health", {}, e)).json();
  it("R8.1 answers a body that HealthResponseSchema accepts, with the confirmed models", async () => {
    const body = await get(env());
    expect(HealthResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({
      providers: {
        groq: { configured: true, model: "openai/gpt-oss-20b" },
        workersAi: { configured: true, model: "@cf/openai/gpt-oss-20b" },
      },
    });
  });
  it.each([[undefined], [""], ["  "]])("R8.2 groq.configured is false when GROQ_API_KEY is %j", async (key) => {
    const body = (await get(env({ GROQ_API_KEY: key }))) as { providers: { groq: { configured: boolean } } };
    expect(body.providers.groq.configured).toBe(false);
  });
  it("R8.2 workersAi.configured is false without the AI binding", async () => {
    const body = (await get(env({ AI: undefined }))) as { providers: { workersAi: { configured: boolean } } };
    expect(body.providers.workersAi.configured).toBe(false);
  });
  it("R8.3 the body holds no secret value or secret length", async () => {
    const res = await createApp().request("/api/health", {}, env());
    const text = await res.text();
    expect(text).not.toContain(GROQ_SECRET);
    expect(text).not.toContain("gsk_");
    expect(text).not.toContain(String(GROQ_SECRET.length));
    expect(Object.keys(JSON.parse(text)).sort()).toEqual(["ok", "providers", "service", "version"]);
  });
  it("R8.3 makes no provider call", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const e = env();
    const run = (e.AI as unknown as { run: ReturnType<typeof vi.fn> }).run;
    await createApp().request("/api/health", {}, e);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
});
