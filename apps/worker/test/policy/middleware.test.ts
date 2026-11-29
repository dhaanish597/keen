// ops-hardening 2.2, 2.3 (R1.6, R1.7, R2.1, R5.1, R5.2, R6.3, R7.1, R7.2): the policy middleware.
import { LOCALES } from "@keen/engine/switchboard";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { AppEnv } from "../../src/app.ts";
import { createApp } from "../../src/app.ts";
import { API_ERROR_STRINGS } from "../../src/errors.ts";
import { API_SET, CORS, ORIGIN, bare, makeEnv } from "./helpers.ts";

const OVER_2KB = "x".repeat(2 * 1024 + 1);
const json = (body: unknown, headers: Record<string, string> = {}): RequestInit =>
  ({ method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

describe("security headers on every response (R1.6)", () => {
  it.each([
    ["200", "/api/health", {}, 200],
    ["401", "/api/stations/me", {}, 401],
    ["404 (unknown path)", "/api/nope", {}, 404],
    ["404 (wrong method)", "/api/analyze", {}, 404],
    ["400", "/api/stations", json({ bad: true }), 400],
  ])("%s carries the API header set and no-store", async (_n, path, init, status) => {
    const app = createApp();
    const res = await app.request(path, init as RequestInit, await makeEnv());
    expect(res.status).toBe(status);
    for (const [name, value] of Object.entries(API_SET)) expect(res.headers.get(name)).toBe(value);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("carries them on a 500", async () => {
    const app = createApp();
    // demo session: the room namespace is not bound in this env, so the call throws.
    const res = await app.request("/api/sessions", json({ mode: "demo", lang: "en" }), await makeEnv());
    expect(res.status).toBe(500);
    for (const [name, value] of Object.entries(API_SET)) expect(res.headers.get(name)).toBe(value);
    expect(await res.json()).toEqual({ ok: false, error: LOCALES.en["api.error.server"] });
  });

  it("carries them on a 503 and a 413 and a 403", async () => {
    const app = createApp();
    const s503 = await app.request("/api/lab", {}, await makeEnv({ LINK_HMAC_KEY: undefined }));
    const s413 = await app.request("/api/pair", json({ p: OVER_2KB }), await makeEnv());
    const s403 = await app.request("/api/pair", json({}, { origin: "https://evil.example" }), await makeEnv());
    expect([s503.status, s413.status, s403.status]).toEqual([503, 413, 403]);
    for (const res of [s503, s413, s403]) for (const [name, value] of Object.entries(API_SET)) expect(res.headers.get(name)).toBe(value);
  });
});

describe("no CORS headers (R1.7)", () => {
  it("removes any a handler adds, and sends none for a preflight", async () => {
    const app = bare((a) => a.get("/api/health", (c) => c.json({ ok: true }, 200, Object.fromEntries(CORS.map((n) => [n, "*"])))));
    const res = await app.request("/api/health", {}, await makeEnv());
    for (const name of CORS) expect(res.headers.has(name)).toBe(false);
    const pre = await createApp().request("/api/pair", { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } }, await makeEnv());
    for (const name of CORS) expect(pre.headers.has(name)).toBe(false);
  });
});

describe("Origin rule before the handler (R2.1)", () => {
  it("answers 403 and never runs the handler or reads the body", async () => {
    const handler = vi.fn((c: import("hono").Context<AppEnv>) => c.json({ ok: true }));
    const app = bare((a) => a.post("/api/pair", handler));
    const request = new Request(`${ORIGIN}/api/pair`, json({ a: 1 }, { origin: "https://evil.example" }));
    const res = await app.request(request, undefined, await makeEnv());
    expect(res.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
    expect(request.bodyUsed).toBe(false);
    expect(await res.json()).toEqual({ ok: false, error: LOCALES.en["api.error.forbidden"] });
  });

  it("answers 403 to Sec-Fetch-Site: cross-site, and lets a request with neither header through", async () => {
    const handler = vi.fn((c: import("hono").Context<AppEnv>) => c.json({ ok: true }));
    const app = bare((a) => a.post("/api/pair", handler));
    const env = await makeEnv();
    expect((await app.request("/api/pair", json({}, { "sec-fetch-site": "cross-site" }), env)).status).toBe(403);
    expect((await app.request("/api/pair", json({}), env)).status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("leaves the Telegram webhook to its secret (R2.2)", async () => {
    const res = await createApp().request("/api/telegram/webhook", json({}, { origin: "https://evil.example" }), await makeEnv());
    expect(res.status).toBe(401); // the secret check, not the Origin rule
  });

  it("answers 403 to a WebSocket upgrade with a foreign or missing Origin (R2.3)", async () => {
    const env = await makeEnv();
    for (const headers of [{ upgrade: "websocket", origin: "https://evil.example" }, { upgrade: "websocket" }] as Record<string, string>[]) {
      const res = await createApp().request("http://keen.test/ws/sessions/Sess_0123456789a?role=station", { headers }, env);
      expect(res.status).toBe(403);
    }
  });
});

describe("body limit (R5.1, R5.2)", () => {
  const run = async (path: string, init: RequestInit) => {
    const handler = vi.fn((c: import("hono").Context<AppEnv>) => c.json({ ok: true }));
    const app = bare((a) => { a.post(path, handler); a.delete(path, handler); });
    const res = await app.request(path, init, await makeEnv());
    return { res, handler };
  };

  it("413 by Content-Length, before the handler", async () => {
    const { res, handler } = await run("/api/pair", { method: "POST", headers: { "content-length": "2049" }, body: OVER_2KB });
    expect(res.status).toBe(413);
    expect(handler).not.toHaveBeenCalled();
    expect(await res.json()).toEqual({ ok: false, error: LOCALES.en["api.error.too_large"] });
  });

  it("413 for a chunked stream with no Content-Length, when the handler reads it, before anything is parsed", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const chunk = new TextEncoder().encode("y".repeat(1024));
        for (let i = 0; i < 3; i++) controller.enqueue(chunk);
        controller.close();
      },
    });
    const parse = vi.fn();
    const init = { method: "POST", body: stream, duplex: "half" } as RequestInit;
    const app = bare((a) => a.post("/api/pair", async (c) => { const text = await c.req.text(); parse(text); return c.json({ ok: true }); }));
    const res = await app.request("/api/pair", init, await makeEnv());
    expect(res.status).toBe(413);
    expect(parse).not.toHaveBeenCalled();
    expect(await res.json()).toEqual({ ok: false, error: LOCALES.en["api.error.too_large"] });
  });

  it("does not read the body before the handler asks for it", async () => {
    const request = new Request(`${ORIGIN}/api/pair`, { method: "POST", body: "{}" });
    const app = bare((a) => a.post("/api/pair", (c) => c.json({ ok: true })));
    expect((await app.request(request, undefined, await makeEnv())).status).toBe(200);
    expect(request.bodyUsed).toBe(false);
  });

  it("400 for a Content-Length that is not a number", async () => {
    const { res, handler } = await run("/api/pair", { method: "POST", headers: { "content-length": "12abc" }, body: "{}" });
    expect(res.status).toBe(400);
    expect(handler).not.toHaveBeenCalled();
  });

  it("lets a body at exactly the limit through", async () => {
    const { res, handler } = await run("/api/pair", { method: "POST", body: "z".repeat(2 * 1024) });
    expect(res.status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("a route with no body answers 413 to a non-empty body (R5.2)", async () => {
    const { res, handler } = await run("/api/stations/me", { method: "DELETE", body: "x" });
    expect(res.status).toBe(413);
    expect(handler).not.toHaveBeenCalled();
  });

  it("analyze allows 16 KB and refuses more", async () => {
    const app = createApp();
    const env = await makeEnv();
    const big = "q".repeat(16 * 1024 + 1);
    const headers = { "content-type": "application/json", "content-length": String(big.length) };
    const over = await app.request("/api/analyze", { method: "POST", headers, body: big }, env);
    expect(over.status).toBe(413);
    const exact = "q".repeat(16 * 1024);
    const fits = await app.request("/api/analyze", { method: "POST", headers: { ...headers, "content-length": String(exact.length) }, body: exact }, env);
    expect(fits.status).toBe(401); // past the size check, refused for the missing token
  });
});

describe("needed secrets (R4.3, R6.3)", () => {
  it("answers 503 not_ready, logs the field name only, and never reaches the handler", async () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((line: unknown) => void lines.push(String(line)));
    const handler = vi.fn((c: import("hono").Context<AppEnv>) => c.json({ ok: true }));
    const app = bare((a) => a.get("/api/lab", handler));
    const res = await app.request("/api/lab", {}, await makeEnv({ LINK_HMAC_KEY: "too-short-secret-value" }));
    spy.mockRestore();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: LOCALES.en["api.error.not_ready"] });
    expect(handler).not.toHaveBeenCalled();
    expect(lines.map((l) => JSON.parse(l))).toEqual([{ event: "env_missing", kind: "LINK_HMAC_KEY" }]);
    expect(lines.join("")).not.toContain("too-short");
  });

  it("the webhook needs its own secret too", async () => {
    const res = await createApp().request("/api/telegram/webhook", json({}), await makeEnv({ TELEGRAM_WEBHOOK_SECRET: undefined }));
    expect(res.status).toBe(503);
  });

  it("health works without any secret", async () => {
    const res = await createApp().request("/api/health", {}, await makeEnv({ LINK_HMAC_KEY: undefined }));
    expect(res.status).toBe(200);
  });
});

describe("the error envelope (R7.1, R7.2)", () => {
  const MARK = "MARKER_77aa";
  const failing = (make: (c: import("hono").Context<AppEnv>) => Response) => bare((a) => a.get("/api/lab", make));

  it("replaces a plain-text error with the envelope for its status", async () => {
    const app = failing(() => new Response(`stack trace ${MARK}`, { status: 426 }));
    const res = await app.request("/api/lab", {}, await makeEnv());
    expect(res.status).toBe(426);
    expect(await res.json()).toEqual({ ok: false, error: LOCALES.en["api.error.unsupported"] });
  });

  it("replaces a JSON error whose sentence is not an api.error string", async () => {
    const app = failing((c) => c.json({ ok: false, error: `Unexpected token ${MARK}` }, 400));
    const body = await (await app.request("/api/lab", {}, await makeEnv())).text();
    expect(body).not.toContain(MARK);
    expect(API_ERROR_STRINGS).toContain((JSON.parse(body) as { error: string }).error);
  });

  it("keeps an approved sentence and its extra headers", async () => {
    const app = failing((c) => c.json({ ok: false, error: LOCALES.en["api.error.rate_limited"] }, 429, { "retry-after": "5" }));
    const res = await app.request("/api/lab", {}, await makeEnv());
    expect(res.headers.get("retry-after")).toBe("5");
    expect(await res.json()).toEqual({ ok: false, error: LOCALES.en["api.error.rate_limited"] });
  });

  it("keeps the pairing sentences for a used or expired code", async () => {
    const app = failing((c) => c.json({ ok: false, error: LOCALES.en["taar.telegram.used"] }, 409));
    expect(await (await app.request("/api/lab", {}, await makeEnv())).json()).toEqual({ ok: false, error: LOCALES.en["taar.telegram.used"] });
  });

  it("an unknown /api path is the 404 envelope, not HTML", async () => {
    const res = await createApp().request("/api/does/not/exist", {}, await makeEnv());
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: false, error: LOCALES.en["api.error.not_found"] });
  });

  it("leaves a 2xx body untouched", async () => {
    const res = await createApp().request("/api/health", {}, await makeEnv());
    expect(((await res.json()) as { ok: boolean }).ok).toBe(true);
  });
});

describe("Hono reference", () => {
  it("the bare app is a Hono app", () => {
    expect(bare(() => {})).toBeInstanceOf(Hono);
  });
});
