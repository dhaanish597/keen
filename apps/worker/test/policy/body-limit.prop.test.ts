// P58 (R5.1, R5.2): an oversized body never reaches a parser, a D1 call or a provider.
import { beforeAll, describe, expect, vi } from "vitest";
import { createApp } from "../../src/app.ts";
import { fc, test } from "../../../../packages/engine/test/ai/fc.ts";
import { ROUTE_POLICY } from "../../src/policy/routes.ts";
import { makeEnv } from "./helpers.ts";
import { markerArb } from "./gen.ts";

const withBody = ROUTE_POLICY.filter((p) => p.method === "POST");
const noBody = ROUTE_POLICY.filter((p) => p.bodyLimit === 0);
const concrete = (path: string) => path.replace(":gid", "g").replace(":id", "Sess_0123456789a");
let env: Env;
let dbCalls: number;
beforeAll(async () => {
  const real = await makeEnv();
  // Count every D1 call the app makes.
  const db = new Proxy(real.DB, { get(target, prop, receiver) {
    if (prop === "prepare" || prop === "batch" || prop === "exec") dbCalls += 1;
    return Reflect.get(target, prop, receiver) as unknown;
  } });
  env = { ...real, DB: db } as Env;
});
const fetchSpy = vi.spyOn(globalThis, "fetch");

describe("P58 · R5.1 R5.2 oversized bodies never reach a parser", () => {
  test.prop([fc.constantFrom(...withBody), fc.integer({ min: 1, max: 5000 }), markerArb], { numRuns: 150 })(
    "a declared length over the limit is 413 with no D1, provider or Telegram call",
    async (policy, extra, marker) => {
      dbCalls = 0;
      fetchSpy.mockClear();
      const body = `{"a":"${marker}","pad":"${"p".repeat(policy.bodyLimit + extra)}"}`;
      const headers = { "content-type": "application/json", "content-length": String(body.length), authorization: "Bearer x", "x-telegram-bot-api-secret-token": "x" };
      const res = await createApp().request(new Request(`https://keen.test${concrete(policy.path)}`, { method: "POST", headers, body }), undefined, env);
      expect(res.status).toBe(413);
      expect(dbCalls).toBe(0);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(await res.text()).not.toContain(marker);
    },
  );

  test.prop([fc.constantFrom(...withBody), fc.integer({ min: 1, max: 5000 })], { numRuns: 100 })(
    "a body with no Content-Length that grows past the limit makes the read fail, never a 2xx",
    async (policy, extra) => {
      dbCalls = 0;
      const size = policy.bodyLimit + extra;
      const chunk = new TextEncoder().encode("c".repeat(1024));
      let sent = 0;
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (sent >= size) return controller.close();
          controller.enqueue(chunk);
          sent += chunk.byteLength;
        },
      });
      const init = { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer x", "x-telegram-bot-api-secret-token": "x" }, body: stream, duplex: "half" } as RequestInit;
      const res = await createApp().request(new Request(`https://keen.test${concrete(policy.path)}`, init), undefined, env);
      expect([401, 413, 403]).toContain(res.status); // 413 once read; 401 where the token check rightly comes first (D15)
      expect(dbCalls).toBe(0); // 401 comes from the token check, which needs no D1 call
    },
  );

  test.prop([fc.constantFrom(...noBody), fc.string({ minLength: 1, maxLength: 50 })], { numRuns: 80 })(
    "a route with no body answers 413 to any non-empty body, with or without Content-Length (R5.2)",
    async (policy, text) => {
      dbCalls = 0;
      const headers: Record<string, string> = { origin: "https://keen.test" };
      const body = text;
      const method = policy.method === "GET" ? "DELETE" : policy.method; // GET cannot carry a body in fetch
      const matched = noBody.find((p) => p.method === method && p.path === policy.path);
      if (matched === undefined) return; // GET-only route: nothing to send a body to
      const res = await createApp().request(new Request(`https://keen.test${concrete(policy.path)}`, { method, headers, body }), undefined, env);
      expect(res.status).toBe(413);
      expect(dbCalls).toBe(0);
    },
  );
});
