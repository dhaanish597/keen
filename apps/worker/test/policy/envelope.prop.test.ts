// P56 (R1.6, R1.7, R7.1-R7.3): every API answer has the headers and a safe envelope.
import { beforeAll, describe, expect } from "vitest";
import { createApp } from "../../src/app.ts";
import { API_ERROR_STRINGS } from "../../src/errors.ts";
import { fc, test } from "../../../../packages/engine/test/ai/fc.ts";
import { API_SET, CORS, makeEnv } from "./helpers.ts";
import { sampleArb, toRequest } from "./gen.ts";

let env: Env;
beforeAll(async () => { env = await makeEnv(); });
const app = createApp();

describe("P56 · R1.6 R1.7 R7.1-R7.3 every API answer has the headers and a safe envelope", () => {
  test.prop([sampleArb], { numRuns: 250 })("headers, no CORS, envelope, no echo", async (sample) => {
    const res = await app.request(toRequest(sample), undefined, env);
    for (const [name, value] of Object.entries(API_SET)) expect(res.headers.get(name)).toBe(value);
    for (const name of CORS) expect(res.headers.has(name)).toBe(false);
    // The one public route (the Graveyard list) may be cached when it answers 200 (replay-graveyard 10.1).
    const publicList = res.status === 200 && new URL(`https://keen.test${sample.path}`).pathname === "/api/graveyard" && sample.method !== "POST";
    expect(res.headers.get("cache-control")).toBe(publicList ? "public, max-age=300" : "no-store");
    const text = await res.text();
    expect(text).not.toContain(sample.marker);
    for (const [, value] of res.headers) expect(value).not.toContain(sample.marker);
    expect(text).not.toMatch(/\bat \S+\.(ts|js):\d+/); // no stack trace
    // A HEAD answer has no body by definition (RFC 9110 9.3.2): its status and headers are still checked above.
    if (res.status >= 400 && sample.method !== "HEAD") {
      const body = JSON.parse(text) as { ok: unknown; error: unknown };
      expect(body.ok).toBe(false);
      expect(API_ERROR_STRINGS).toContain(body.error);
      expect((body.error as string).length).toBeLessThanOrEqual(200);
      expect(Object.keys(body).sort()).toEqual(["error", "ok"]);
    }
  });

  test("an unknown /api path gets the 404 envelope, whatever the method (R7.3)", async () => {
    for (const method of ["GET", "POST", "PUT", "DELETE", "PATCH"]) {
      const res = await app.request(new Request("https://keen.test/api/nothing/here", { method, body: method === "GET" ? null : "{}" }), undefined, env);
      expect(res.status).toBe(404);
      expect(((await res.json()) as { error: string }).error).toBe(API_ERROR_STRINGS.find((s) => s === "Not found"));
    }
  });
});

describe("regression examples for P56", () => {
  test("a broken JSON body with a marker never comes back", async () => {
    const res = await app.request(new Request("https://keen.test/api/stations", { method: "POST", headers: { "content-type": "application/json" }, body: '{"nickname":"kxmarkdeadbeef0001' }), undefined, env);
    expect(res.status).toBe(400);
    expect(await res.text()).not.toContain("kxmark");
  });
  test("fc is available", () => { expect(fc).toBeDefined(); });
});
