import { afterEach, describe, expect, it, vi } from "vitest";
import { MESSAGES } from "../../src/ai/messages.ts";
import { HMAC_KEY, SESSION, START, WINDOW, bodyOf, guardianToken, makeRig, token } from "./helpers.ts";
const request = { lang: "en", window: WINDOW };
afterEach(() => vi.restoreAllMocks());
describe("POST /api/analyze authentication (R3.1)", () => {
  async function untouched(rig: Awaited<ReturnType<typeof makeRig>>, res: Response, sent: Request) {
    expect(res.status).toBe(401);
    expect(await bodyOf(res)).toEqual({ ok: false, error: MESSAGES.restart });
    expect(sent.bodyUsed).toBe(false);
    expect(rig.groqBodies).toHaveLength(0);
    expect(rig.aiInputs).toHaveLength(0);
    expect(rig.raw.prepare("SELECT count(*) AS n FROM rate_limits").get()).toEqual({ n: 0 });
  }
  it.each([
    ["no Authorization header", async () => null],
    ["a non-Bearer scheme", async () => "scheme"],
    ["garbage", async () => "not-a-token"],
    ["an empty bearer", async () => ""],
  ])("answers 401 for %s, before reading the body, counting a limit or calling a model", async (_n, make) => {
    const rig = await makeRig();
    const tok = await make();
    const { request: sent, response } = rig.post({
      token: tok === "scheme" ? null : tok,
      headers: tok === "scheme" ? { authorization: "Basic abc" } : {},
      body: JSON.stringify(request),
    });
    await untouched(rig, await response, sent);
  });
  it("answers 401 for a tampered token", async () => {
    const rig = await makeRig();
    const good = await token(START);
    const bad = `${good.slice(0, -2)}${good.endsWith("AA") ? "BB" : "AA"}`;
    const { request: sent, response } = rig.post({ token: bad, body: JSON.stringify(request) });
    await untouched(rig, await response, sent);
  });
  it("answers 401 for a guardian-role token", async () => {
    const rig = await makeRig();
    const { request: sent, response } = rig.post({ token: await guardianToken(START), body: JSON.stringify(request) });
    await untouched(rig, await response, sent);
  });
  it("answers 401 for an expired token", async () => {
    const rig = await makeRig();
    const expired = await token(START, { exp: Math.floor(START / 1000) - 1 });
    const { request: sent, response } = rig.post({ token: expired, body: JSON.stringify(request) });
    await untouched(rig, await response, sent);
  });
  it("answers 401 for a token signed with another key", async () => {
    const rig = await makeRig({ hmacKey: `${HMAC_KEY}-other` });
    const { request: sent, response } = rig.post({ token: await token(START), body: JSON.stringify(request) });
    await untouched(rig, await response, sent);
  });
  // ops-hardening R4.3 and R6.3 replace the older 401 here: a missing key is a server fault (503
  // api.error.not_ready), found by the policy middleware before the handler, a model call or a counter.
  it("answers 503, not 401 or 500, when the server has no HMAC key", async () => {
    const rig = await makeRig({ hmacKey: undefined });
    const { request: sent, response } = rig.post({ token: await token(START), body: JSON.stringify(request) });
    const res = await response;
    expect(res.status).toBe(503);
    expect(sent.bodyUsed).toBe(false);
    expect(rig.groqBodies).toHaveLength(0);
    expect(rig.aiInputs).toHaveLength(0);
    expect(rig.raw.prepare("SELECT count(*) AS n FROM rate_limits").get()).toEqual({ n: 0 });
  });
});
describe("POST /api/analyze body checks (R3.4, R3.5)", () => {
  const none = (rig: Awaited<ReturnType<typeof makeRig>>) => {
    expect(rig.groqBodies).toHaveLength(0);
    expect(rig.aiInputs).toHaveLength(0);
  };
  it("answers 415 when the content type is not JSON, before the size check", async () => {
    const rig = await makeRig();
    const res = await rig.post({ token: await token(START), body: "x".repeat(20_000), headers: { "content-type": "text/plain" } }).response;
    expect(res.status).toBe(415);
    expect((await bodyOf(res)).ok).toBe(false);
    none(rig);
  });
  it("answers 413 for a body over 16 KB, before the schema check", async () => {
    const rig = await makeRig();
    const big = JSON.stringify({ lang: "en", window: [{ id: "u1", t: 0, text: "x".repeat(17_000) }] });
    const res = await rig.send(big);
    expect(res.status).toBe(413);
    none(rig);
  });
  it("answers 413 for a body over 16 KB with no content-length header", async () => {
    const rig = await makeRig();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("{".repeat(10_000)));
        controller.enqueue(new TextEncoder().encode("}".repeat(10_000)));
        controller.close();
      },
    });
    const init = { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${await token(START)}` }, body: stream, duplex: "half" } as RequestInit;
    const res = await rig.app.request(new Request("http://keen.test/api/analyze", init), undefined, rig.env);
    expect(res.status).toBe(413);
    none(rig);
  });
  it.each([
    ["not JSON", "{nope"],
    ["an array", "[]"],
    ["an unknown field", JSON.stringify({ ...request, extra: 1 })],
    ["a bad lang", JSON.stringify({ ...request, lang: "fr" })],
    ["no window", JSON.stringify({ lang: "en" })],
    ["an empty window", JSON.stringify({ lang: "en", window: [] })],
    ["7 utterances", JSON.stringify({ lang: "en", window: Array.from({ length: 7 }, (_, i) => ({ id: `u${i}`, t: i, text: "hello" })) })],
    ["duplicate ids", JSON.stringify({ lang: "en", window: [WINDOW[0], WINDOW[0]] })],
    ["a long text", JSON.stringify({ lang: "en", window: [{ id: "u1", t: 0, text: "x".repeat(501) }] })],
  ])("answers 400 for %s", async (_n, body) => {
    const rig = await makeRig();
    const res = await rig.send(body);
    expect(res.status).toBe(400);
    expect(await bodyOf(res)).toEqual({ ok: false, error: MESSAGES.badRequest });
    none(rig);
  });
  it("R3.5 answers 400 when the body sessionId differs from the token's", async () => {
    const rig = await makeRig();
    const res = await rig.send({ ...request, sessionId: "Other_0123456789" });
    expect(res.status).toBe(400);
    none(rig);
  });
  it("R3.5 accepts a body sessionId equal to the token's", async () => {
    const rig = await makeRig();
    expect((await rig.send({ ...request, sessionId: SESSION })).status).toBe(200);
  });
});
