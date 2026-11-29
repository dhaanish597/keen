import { describe, expect, it, vi } from "vitest";
import { unpairBrowser } from "./unpair-client.ts";
const reply = (status: number) => vi.fn<typeof fetch>(async () => new Response("{}", { status }));
describe("unpairBrowser (DELETE /api/guardian/me)", () => {
  it("sends the guardian key as a Bearer header, never in the URL, and says removed on 200", async () => {
    const fetchFn = reply(200);
    expect(await unpairBrowser(fetchFn, "v1.gk.key")).toBe("removed");
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/guardian/me");
    expect(init.method).toBe("DELETE");
    expect(init.headers).toEqual({ authorization: "Bearer v1.gk.key" });
  });
  it("treats 401 as already unpaired", async () => {
    expect(await unpairBrowser(reply(401), "k")).toBe("gone");
  });
  it.each([[429], [500]])("says failed for HTTP %i and when the network throws", async (status) => {
    expect(await unpairBrowser(reply(status), "k")).toBe("failed");
    expect(await unpairBrowser(vi.fn<typeof fetch>().mockRejectedValue(new Error("offline")), "k")).toBe("failed");
  });
});
