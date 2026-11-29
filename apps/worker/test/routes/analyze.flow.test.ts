import { AnalyzeResponseSchema } from "@keen/engine";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SIGNAL_EXTRACTOR_PROMPT } from "../../src/ai/prompts.generated.ts";
import { MESSAGES } from "../../src/ai/messages.ts";
import { clientKey } from "../../src/limits/client-key.ts";
import { LIMITS, buildCheck, modelCallCheck, sessionKey } from "../../src/limits/policy.ts";
import type { CounterStore } from "../../src/limits/counter-store.ts";
import { HMAC_KEY, SESSION, START, WINDOW, bodyOf, groqChat, makeRig, token, validSignal } from "./helpers.ts";
const request = { lang: "en", window: WINDOW };
afterEach(() => vi.restoreAllMocks());
const telemetry = (rig: Awaited<ReturnType<typeof makeRig>>) =>
  rig.raw.prepare("SELECT provider, ok, degraded, retry, outcome FROM telemetry ORDER BY id").all();
describe("POST /api/analyze success path", () => {
  it("R3.2 answers a schema-valid response from Groq with the extractor prompt and the escaped transcript", async () => {
    const rig = await makeRig();
    const res = await rig.send(request);
    expect(res.status).toBe(200);
    const body = await bodyOf(res);
    expect(AnalyzeResponseSchema.safeParse(body).success).toBe(true);
    expect(body).toMatchObject({ ok: true, provider: "groq", model: "openai/gpt-oss-20b", degraded: false });
    expect(body["signals"]).toEqual([{ ...validSignal, source: "llm" }]);
    const messages = rig.groqBodies[0]?.["messages"] as { role: string; content: string }[];
    expect(messages[0]).toEqual({ role: "system", content: SIGNAL_EXTRACTOR_PROMPT });
    expect(messages[1]?.content).toBe('<transcript lang="en">\n[u1] this is the cyber crime branch\n[u2] do not tell your family\n</transcript>');
  });
  it("R3.2 re-redacts the window, including a run split across utterances", async () => {
    const rig = await makeRig();
    const window = [
      { id: "u1", t: 0, text: "my number is 98765" },
      { id: "u2", t: 1, text: "43210 and mail a.b@example.com" },
    ];
    await rig.send({ lang: "en", window });
    const user = (rig.groqBodies[0]?.["messages"] as { content: string }[])[1]?.content ?? "";
    expect(user).not.toMatch(/\d{5}/);
    expect(user).not.toContain("example.com");
    expect(user).toContain("[NUM]");
    expect(user).toContain("[EMAIL]");
  });
  it("R3.3 grounds signals against the re-redacted window, not the window as sent", async () => {
    const original = { type: "CREDENTIAL_REQUEST", confidence: 0.9, evidence: "is 987654321", utteranceId: "u1" };
    const redacted = { type: "CREDENTIAL_REQUEST", confidence: 0.9, evidence: "is [NUM]", utteranceId: "u1" };
    const rig = await makeRig({ groq: () => groqChat([original, redacted]) });
    const body = await bodyOf(await rig.send({ lang: "en", window: [{ id: "u1", t: 0, text: "my number is 987654321" }] }));
    expect((body["signals"] as { evidence: string }[]).map((s) => s.evidence)).toEqual(["is [NUM]"]);
  });
  it("R4.1 falls to Workers AI when Groq fails", async () => {
    const rig = await makeRig({ groq: () => new Response("{}", { status: 503 }) });
    const body = await bodyOf(await rig.send(request));
    expect(body).toMatchObject({ provider: "workers_ai", model: "@cf/openai/gpt-oss-20b", degraded: false });
    expect(rig.aiInputs).toHaveLength(1);
  });
  it("R4.6 skips Groq with no key, and uses Workers AI only", async () => {
    const rig = await makeRig({ groqKey: "" });
    const body = await bodyOf(await rig.send(request));
    expect(body["provider"]).toBe("workers_ai");
    expect(rig.groqBodies).toHaveLength(0);
  });
  it("answers lexicon-only with no provider configured", async () => {
    const rig = await makeRig({ groqKey: undefined, hasAi: false });
    const body = await bodyOf(await rig.send(request));
    expect(body).toMatchObject({ ok: true, provider: "lexicon", model: "none", degraded: true, signals: [] });
  });
  it("R4.7 answers lexicon-only when every provider fails", async () => {
    const rig = await makeRig({ groq: () => new Response("{}", { status: 500 }), ai: () => ({ nope: 1 }) });
    const res = await rig.send(request);
    expect(res.status).toBe(200);
    expect(await bodyOf(res)).toMatchObject({ provider: "lexicon", degraded: true, signals: [] });
  });
});
describe("POST /api/analyze limits", () => {
  it("R6.1 answers 429 for the 31st request in a minute, with no model call, and recovers next minute", async () => {
    const rig = await makeRig();
    for (let i = 0; i < 30; i += 1) expect((await rig.send(request)).status).toBe(200);
    const calls = rig.groqBodies.length;
    const limited = await rig.send(request);
    expect(limited.status).toBe(429);
    expect(await bodyOf(limited)).toEqual({ ok: false, error: MESSAGES.busy });
    expect(rig.groqBodies).toHaveLength(calls);
    rig.clock.now += 60_000;
    expect((await rig.send(request, await token(rig.clock.now))).status).toBe(200);
  });
  it("R6.2 answers 429 once a client has made 600 requests today, for any session", async () => {
    const rig = await makeRig();
    const client = await clientKey("203.0.113.5", HMAC_KEY);
    for (let i = 0; i < 600; i += 1) await rig.store.tryConsume([buildCheck(`ip-day:${client}`, LIMITS.analyzePerIpDay, START)]);
    expect((await rig.send(request)).status).toBe(429);
    expect((await rig.send(request, undefined, "198.51.100.9")).status).toBe(200);
  });
  it("R6.3 keys the model-call budget by the token's sessionId: 40 calls, then lexicon-only", async () => {
    const rig = await makeRig();
    const key = await sessionKey(SESSION);
    for (let i = 0; i < 39; i += 1) await rig.store.tryConsume([modelCallCheck(key, START)]);
    expect(await bodyOf(await rig.send(request))).toMatchObject({ provider: "groq", degraded: false });
    const spent = await bodyOf(await rig.send(request));
    expect(spent).toMatchObject({ provider: "lexicon", degraded: true });
    expect(rig.groqBodies).toHaveLength(1);
    const other = await token(START, { sessionId: "Other_0123456789" });
    expect(await bodyOf(await rig.send(request, other))).toMatchObject({ provider: "groq" });
  });
  it("R6.3 the model-call budget does not reset at 00:00 UTC", async () => {
    const rig = await makeRig();
    const key = await sessionKey(SESSION);
    for (let i = 0; i < 40; i += 1) await rig.store.tryConsume([modelCallCheck(key, START)]);
    rig.clock.now = Date.UTC(2026, 10, 30, 0, 5);
    expect(await bodyOf(await rig.send(request, await token(rig.clock.now)))).toMatchObject({ provider: "lexicon" });
  });
  it("privacy L4 never hands the counter store a key that holds the raw session ID", async () => {
    const seen: string[] = [];
    const inner = (await makeRig()).store;
    const recording: CounterStore = { tryConsume: async (checks) => { seen.push(...checks.map((c) => c.key)); return inner.tryConsume(checks); } };
    const rig = await makeRig({ store: recording });
    expect((await bodyOf(await rig.send(request)))["provider"]).toBe("groq");
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.filter((k) => k.includes(SESSION))).toEqual([]);
    expect(seen.some((k) => k.startsWith("sess-min:")) && seen.some((k) => k.startsWith("calls:"))).toBe(true);
  });
  it("R6.6 answers lexicon-only and logs limits_unavailable when the counters fail", async () => {
    const broken: CounterStore = { tryConsume: async () => { throw new Error("D1 down"); } };
    const rig = await makeRig({ store: broken });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await rig.send(request);
    expect(res.status).toBe(200);
    expect(await bodyOf(res)).toMatchObject({ provider: "lexicon", degraded: true });
    expect(rig.groqBodies).toHaveLength(0);
    expect(JSON.stringify(error.mock.calls)).toContain("limits_unavailable");
  });
  it("R6.6 a model-call budget that fails stops model calls, not the request", async () => {
    let calls = 0;
    const flaky: CounterStore = {
      tryConsume: async (checks) => {
        calls += 1;
        if (calls > 1) throw new Error("D1 down");
        return checks.map(() => true);
      },
    };
    const rig = await makeRig({ store: flaky });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await bodyOf(await rig.send(request))).toMatchObject({ provider: "lexicon", degraded: true });
    expect(rig.groqBodies).toHaveLength(0);
  });
});
describe("POST /api/analyze telemetry and logs", () => {
  it("R7.2 writes one row per attempt and one lexicon row, through waitUntil", async () => {
    const rig = await makeRig({ groq: () => new Response("{}", { status: 500 }), ai: () => ({ nope: 1 }) });
    await rig.send(request);
    await rig.flush();
    expect(telemetry(rig)).toEqual([
      { provider: "groq", ok: 0, degraded: 0, retry: 0, outcome: "http_error" },
      { provider: "workers_ai", ok: 0, degraded: 0, retry: 0, outcome: "schema_error" },
      { provider: "lexicon", ok: 0, degraded: 1, retry: 0, outcome: "schema_error" },
    ]);
  });
  it("R7.3 a telemetry failure leaves the response unchanged", async () => {
    const rig = await makeRig();
    rig.raw.exec("DROP TABLE telemetry");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await rig.send(request);
    await rig.flush();
    expect(res.status).toBe(200);
    expect(await bodyOf(res)).toMatchObject({ provider: "groq", degraded: false });
    expect(JSON.stringify(error.mock.calls)).toContain("telemetry_failed");
  });
  it("R11.1 logs hold no window text, evidence, model output, address, token or key", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const secretText = "ZEBRA-WINDOW-TEXT";
    const tok = await token(START);
    for (const rigOptions of [
      { groq: () => new Response("{}", { status: 429, headers: { "retry-after": "5" } }), ai: () => ({ bad: 1 }) },
      { groq: () => new Response("<html>MODEL-OUTPUT-XYZ", { status: 200 }) },
      { groq: () => groqChat([{ ...validSignal, evidence: secretText }]) },
    ]) {
      const rig = await makeRig(rigOptions);
      await rig.send({ lang: "en", window: [{ id: "u1", t: 0, text: `${secretText} cyber crime branch` }] }, tok, "203.0.113.77");
      await rig.send("{ not json ZEBRA-WINDOW-TEXT", tok);
      await rig.send(request, "bad.token");
      await rig.flush();
    }
    const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
    for (const secret of [secretText, "MODEL-OUTPUT-XYZ", "203.0.113.77", tok, "gsk_test_key", HMAC_KEY]) expect(logged).not.toContain(secret);
  });
  it("R5.1 answers the lexicon-only response when a response fails its schema", async () => {
    const { validResponseOrLexicon } = await import("../../src/ai/analyze-service.ts");
    const invalid = { ok: true, signals: [], provider: "groq", model: "", latencyMs: -1, degraded: false } as never;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(validResponseOrLexicon(invalid, 12)).toEqual({ ok: true, signals: [], provider: "lexicon", model: "none", latencyMs: 12, degraded: true });
    expect(JSON.stringify(error.mock.calls)).toContain("response_invalid");
  });
});
