import { describe, expect, it, vi } from "vitest";
import { removeStationOnServer } from "./station-api.ts";
const reply = (status: number) => vi.fn<typeof fetch>(async () => new Response("{}", { status }));
describe("removeStationOnServer (DELETE /api/stations/me)", () => {
  it("sends the station credential as a Bearer header, and says removed on 200", async () => {
    const fetchFn = reply(200);
    expect(await removeStationOnServer(fetchFn, "cred-1")).toBe("removed");
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/stations/me");
    expect(init.method).toBe("DELETE");
    expect(init.headers).toEqual({ authorization: "Bearer cred-1" });
  });
  it("treats 401 as already gone: the credential only works while the station row exists", async () => {
    expect(await removeStationOnServer(reply(401), "cred-1")).toBe("gone");
  });
  it.each([[429], [500], [403]])("says failed for HTTP %i, so nothing is cleared locally", async (status) => {
    expect(await removeStationOnServer(reply(status), "cred-1")).toBe("failed");
  });
  it("says failed when the network throws", async () => {
    expect(await removeStationOnServer(vi.fn<typeof fetch>().mockRejectedValue(new Error("offline")), "cred-1")).toBe("failed");
  });
});
