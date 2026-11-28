import { describe, expect, it } from "vitest";
import { fetchHealth } from "./health.ts";

const respond = (status: number, body: unknown) => async () =>
  new Response(JSON.stringify(body), { status });

describe("fetchHealth", () => {
  it("reports up with the version on a healthy response", async () => {
    const state = await fetchHealth(respond(200, { ok: true, version: "0.0.0" }));
    expect(state).toEqual({ status: "up", version: "0.0.0" });
  });

  it("reports down on a non-2xx status", async () => {
    expect(await fetchHealth(respond(503, {}))).toEqual({ status: "down", reason: "HTTP 503" });
  });

  it("reports down on an unexpected body", async () => {
    const state = await fetchHealth(respond(200, { ok: "yes" }));
    expect(state).toEqual({ status: "down", reason: "Unexpected response" });
  });

  it("reports down when the network fails", async () => {
    const failing = async (): Promise<Response> => {
      throw new TypeError("offline");
    };
    expect(await fetchHealth(failing)).toEqual({ status: "down", reason: "Network error" });
  });
});
