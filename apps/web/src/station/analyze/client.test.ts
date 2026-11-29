import { afterEach, describe, expect, it, vi } from "vitest";
import { ANALYZE_TIMEOUT_MS, analyze } from "./client.ts";
const body = { sessionId: "abcdefghijklmnop", lang: "en" as const, window: [{ id: "u1", t: 1, text: "hello" }] };
const okJson = { ok: true, signals: [], provider: "groq", model: "m", latencyMs: 12, degraded: false };
const reply = (status: number, json: unknown): typeof fetch => (async () => new Response(JSON.stringify(json), { status })) as typeof fetch;
afterEach(() => vi.restoreAllMocks());
describe("analyze client", () => {
  it("posts the window with the station token as a Bearer header", async () => {
    const fetchFn = vi.fn(reply(200, okJson));
    await analyze({ fetch: fetchFn, token: "tok-1" }, body);
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/analyze");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok-1");
    expect(JSON.parse(init.body as string)).toEqual(body);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it("returns the response and whether it was degraded", async () => {
    expect(await analyze({ fetch: reply(200, okJson), token: "t" }, body)).toMatchObject({ kind: "ok", degraded: false });
    const lexicon = { ...okJson, provider: "lexicon", degraded: true };
    expect(await analyze({ fetch: reply(200, lexicon), token: "t" }, body)).toMatchObject({ kind: "ok", degraded: true });
  });
  it("maps 429, 401 and other failures", async () => {
    const err = { ok: false, error: "Please wait." };
    expect((await analyze({ fetch: reply(429, err), token: "t" }, body)).kind).toBe("rate_limited");
    expect((await analyze({ fetch: reply(401, err), token: "t" }, body)).kind).toBe("unauthorized");
    expect((await analyze({ fetch: reply(500, err), token: "t" }, body)).kind).toBe("failed");
  });
  it("counts a schema failure, an ok:false body and a thrown fetch as failed", async () => {
    expect((await analyze({ fetch: reply(200, { nope: 1 }), token: "t" }, body)).kind).toBe("failed");
    expect((await analyze({ fetch: reply(200, { ok: false, error: "x" }), token: "t" }, body)).kind).toBe("failed");
    const boom: typeof fetch = async () => { throw new TypeError("offline"); };
    expect((await analyze({ fetch: boom, token: "t" }, body)).kind).toBe("failed");
  });
  it("gives the request 8 s", async () => {
    expect(ANALYZE_TIMEOUT_MS).toBe(8_000);
    const seen: number[] = [];
    await analyze({ fetch: reply(200, okJson), token: "t", timeoutSignal: (ms) => (seen.push(ms), new AbortController().signal) }, body);
    expect(seen).toEqual([8_000]);
  });
  it("never logs the text", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => undefined));
    await analyze({ fetch: reply(500, { ok: false, error: "x" }), token: "t" }, { ...body, window: [{ id: "u1", t: 1, text: "secret caller words" }] });
    await analyze({ fetch: async () => { throw new Error("secret caller words"); }, token: "t" }, body);
    expect(spies.every((spy) => spy.mock.calls.length === 0)).toBe(true);
  });
});
