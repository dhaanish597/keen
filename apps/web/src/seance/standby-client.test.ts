import { describe, expect, it, vi } from "vitest";
import { fetchLive } from "./standby-client.ts";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
describe("fetchLive (seance-view R2.1, R2.4)", () => {
  it("asks GET /api/guardian/live with the guardian key as a Bearer header, never in the URL", async () => {
    const fetchFn = vi.fn(async () => json({ ok: true, live: false }));
    await fetchLive(fetchFn as unknown as typeof fetch, "v1.gk.key");
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/guardian/live");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer v1.gk.key");
  });
  it("maps live, idle, 401 and every failure", async () => {
    const live = { ok: true, live: true, sessionId: "abcdefghijklmnop", guardianToken: "tok", expiresAt: 1_800_000_000_000 };
    expect(await fetchLive((async () => json(live)) as typeof fetch, "k")).toEqual({ kind: "live", sessionId: "abcdefghijklmnop", token: "tok", expiresAt: 1_800_000_000_000 });
    expect(await fetchLive((async () => json({ ok: true, live: false })) as typeof fetch, "k")).toEqual({ kind: "idle" });
    expect(await fetchLive((async () => json({ ok: false, error: "x" }, 401)) as typeof fetch, "k")).toEqual({ kind: "unauthorized" });
    expect(await fetchLive((async () => json({ ok: false, error: "x" }, 429)) as typeof fetch, "k")).toEqual({ kind: "failed" });
    expect(await fetchLive((async () => json({ nonsense: 1 })) as typeof fetch, "k")).toEqual({ kind: "failed" });
    expect(await fetchLive((async () => new Response("not json")) as typeof fetch, "k")).toEqual({ kind: "failed" });
    expect(await fetchLive((async () => { throw new Error("offline"); }) as typeof fetch, "k")).toEqual({ kind: "failed" });
  });
});
