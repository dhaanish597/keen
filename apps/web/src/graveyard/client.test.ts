import type { GraveyardPage, Tombstone, TombstoneSubmit } from "@keen/engine";
import { describe, expect, it, vi } from "vitest";
import { fetchGraveyard, submitTombstone } from "./client.ts";

const row = (id: string): Tombstone => ({
  id, status: "approved", family: "bank_kyc", maxStage: 5, trail: [1, 3, 5], explanation: ["explain.signal.payment_demand"],
  lang: "en", day: "2026-11-29", source: "live", approvedDay: "2026-11-30",
});
const page = (n: number, nextCursor: string | null = null): GraveyardPage => ({
  ok: true, tombstones: Array.from({ length: n }, (_, i) => row(`row${String(i).padStart(9, "0")}`)), nextCursor,
});
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const asFetch = (fn: (url: string, init?: RequestInit) => Promise<Response>): typeof fetch => fn as unknown as typeof fetch;

describe("fetchGraveyard (replay-graveyard 10.1)", () => {
  it("GETs /api/graveyard with no body, no credentials and no cursor on the first page", async () => {
    const fn = vi.fn(async () => json(page(2)));
    const result = await fetchGraveyard(asFetch(fn), null);
    expect(fn).toHaveBeenCalledWith("/api/graveyard", { method: "GET" });
    expect(result).toEqual({ ok: true, page: page(2) });
  });
  it("sends the cursor, URL-encoded", async () => {
    const fn = vi.fn(async (_url: string, _init?: RequestInit) => json(page(1)));
    await fetchGraveyard(asFetch(fn), "2026-11-30.abcdefghijkl");
    expect(fn.mock.calls[0]?.[0]).toBe("/api/graveyard?cursor=2026-11-30.abcdefghijkl");
  });
  it("is network when fetch throws, rejected on a non-2xx status and invalid on a body that fails the schema", async () => {
    expect(await fetchGraveyard(asFetch(async () => { throw new Error("offline"); }), null)).toEqual({ ok: false, reason: "network" });
    expect(await fetchGraveyard(asFetch(async () => json({ ok: false, error: "x" }, 500)), null)).toEqual({ ok: false, reason: "rejected" });
    expect(await fetchGraveyard(asFetch(async () => json({ ok: true, tombstones: [{ id: "x" }], nextCursor: null })), null)).toEqual({ ok: false, reason: "invalid" });
    expect(await fetchGraveyard(asFetch(async () => new Response("<html>", { status: 200 })), null)).toEqual({ ok: false, reason: "invalid" });
  });
  it("does not trust a page that carries an extra field", async () => {
    const body = { ...page(1), extra: "caller words" };
    expect(await fetchGraveyard(asFetch(async () => json(body)), null)).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("submitTombstone (replay-graveyard 7.4)", () => {
  const body: TombstoneSubmit = { family: "bank_kyc", maxStage: 5, trail: [1, 3, 5], explanation: ["explain.signal.payment_demand"], lang: "en", day: "2026-11-29", source: "live" };
  it("POSTs exactly the previewed body with the station token", async () => {
    const fn = vi.fn(async () => json({ ok: true, id: "abcdefghijkl", status: "pending" }, 201));
    expect(await submitTombstone(asFetch(fn), "tok", body)).toEqual({ ok: true, id: "abcdefghijkl" });
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/graveyard");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "content-type": "application/json", authorization: "Bearer tok" });
    expect(JSON.parse(init.body as string)).toEqual(body);
  });
  it.each([[401, "unauthorized"], [429, "rate_limited"], [400, "rejected"], [500, "rejected"]] as const)("maps %s to %s", async (status, reason) => {
    expect(await submitTombstone(asFetch(async () => json({ ok: false }, status)), "tok", body)).toEqual({ ok: false, reason });
  });
  it("is network when fetch throws and invalid when the answer is not the expected shape", async () => {
    expect(await submitTombstone(asFetch(async () => { throw new Error("x"); }), "tok", body)).toEqual({ ok: false, reason: "network" });
    expect(await submitTombstone(asFetch(async () => json({ ok: true }, 201)), "tok", body)).toEqual({ ok: false, reason: "invalid" });
  });
});
