import { describe, expect, it, vi } from "vitest";
import { fetchLab } from "./lab-client.ts";
const zero = { ok: 0, timeout: 0, rate_limited: 0, schema_error: 0, http_error: 0 };
const stats = { calls: 0, ok: 0, retries: 0, outcomes: zero, p50Ms: null, p95Ms: null };
const good = { ok: true, windowHours: 24, providers: { groq: stats, workers_ai: stats, lexicon: stats }, degradedResponses: 0, totalResponses: 0 };
const reply = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });
describe("fetchLab (ops-hardening 11.1, 11.3)", () => {
  it("asks GET /api/lab once and parses the answer with the shared schema", async () => {
    const fn = vi.fn(async () => reply(good));
    const result = await fetchLab(fn as unknown as typeof fetch);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("/api/lab", { method: "GET" });
    expect(result).toEqual({ ok: true, lab: good });
  });
  it("maps 429 to busy", async () => {
    expect(await fetchLab((async () => reply({ ok: false, error: "x" }, 429)) as unknown as typeof fetch)).toEqual({ ok: false, reason: "busy" });
  });
  it.each([500, 503, 404])("maps status %i to down", async (status) => {
    expect(await fetchLab((async () => reply({ ok: false, error: "x" }, status)) as unknown as typeof fetch)).toEqual({ ok: false, reason: "down" });
  });
  it("maps a network failure, broken JSON and a wrong shape to down, and never throws", async () => {
    const offline = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    const broken = (async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch;
    const wrong = (async () => reply({ ...good, windowHours: 1 })) as unknown as typeof fetch;
    const extra = (async () => reply({ ...good, secret: "x" })) as unknown as typeof fetch;
    for (const f of [offline, broken, wrong, extra]) expect(await fetchLab(f)).toEqual({ ok: false, reason: "down" });
  });
});
