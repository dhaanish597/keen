import { createApp } from "../../src/app.ts";
import type { AppDeps } from "../../src/ai/app-deps.ts";
import { signToken } from "../../src/signing/tokens.ts";
import { createMemoryCounterStore } from "../../src/limits/memory-counter-store.ts";
import type { CounterStore } from "../../src/limits/counter-store.ts";
import { migratedD1 } from "../support/sqlite-d1.ts";
export const HMAC_KEY = "test-hmac-key-0123456789-abcdefghijklmnop";
export const SESSION = "Sess_0123456789a";
export const START = Date.UTC(2026, 10, 29, 12, 0, 30);
export const URL = "http://keen.test/api/analyze";
export const WINDOW = [
  { id: "u1", t: 0, text: "this is the cyber crime branch" },
  { id: "u2", t: 4, text: "do not tell your family" },
];
export const validSignal = {
  type: "AUTHORITY_CLAIM", confidence: 0.9, evidence: "cyber crime branch", utteranceId: "u1",
};
export const groqChat = (signals: readonly unknown[]): Response =>
  Response.json({ choices: [{ message: { content: JSON.stringify({ signals }) } }] });
export const aiOutput = (signals: readonly unknown[]): unknown => ({
  choices: [{ message: { content: JSON.stringify({ signals }) } }],
});
export type Handler = (body: Record<string, unknown>) => Response | Promise<Response>;
export async function token(nowMs: number, over: Partial<Parameters<typeof signToken>[0]> = {}): Promise<string> {
  return signToken(
    { sessionId: SESSION, stationId: null, role: "station", gid: null, exp: Math.floor(nowMs / 1000) + 600, ...over },
    HMAC_KEY,
  );
}
export async function guardianToken(nowMs: number): Promise<string> {
  return token(nowMs, { role: "guardian", gid: "gid012345678", stationId: "Stat_0123456789a" });
}
export type RigOptions = Readonly<{
  groq?: Handler;
  ai?: (input: Record<string, unknown>) => unknown | Promise<unknown>;
  store?: CounterStore;
  groqKey?: string | undefined;
  hasAi?: boolean;
  timeoutMs?: number;
  hmacKey?: string | undefined;
}>;
export async function makeRig(options: RigOptions = {}) {
  const { db, raw } = await migratedD1();
  const clock = { now: START };
  const groqBodies: Record<string, unknown>[] = [];
  const aiInputs: Record<string, unknown>[] = [];
  const pending: Promise<unknown>[] = [];
  const groq = options.groq ?? (() => groqChat([validSignal]));
  const fetchFake: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    groqBodies.push(body);
    return groq(body);
  };
  const ai = {
    async run(_model: string, input: Record<string, unknown>) {
      aiInputs.push(input);
      return (options.ai ?? (() => aiOutput([validSignal])))(input);
    },
  };
  const store = options.store ?? createMemoryCounterStore();
  const deps: Partial<AppDeps> = {
    fetch: fetchFake,
    now: () => clock.now,
    counterStore: () => store,
    providerTimeoutMs: options.timeoutMs ?? 30,
  };
  const app = createApp(deps);
  const env = {
    APP_VERSION: "0",
    DB: db,
    LINK_HMAC_KEY: "hmacKey" in options ? options.hmacKey : HMAC_KEY,
    GROQ_API_KEY: "groqKey" in options ? options.groqKey : "gsk_test_key",
    ...(options.hasAi === false ? {} : { AI: ai }),
  } as unknown as Env;
  const ctx = { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException: () => {} };
  const post = (init: { token?: string | null; body?: BodyInit | null; headers?: Record<string, string>; ip?: string }) => {
    const headers: Record<string, string> = { "content-type": "application/json", "cf-connecting-ip": init.ip ?? "203.0.113.5", ...init.headers };
    if (init.token !== null && init.token !== undefined) headers["authorization"] = `Bearer ${init.token}`;
    const request = new Request(URL, { method: "POST", headers, body: init.body ?? null });
    return { request, response: app.request(request, undefined, env, ctx as unknown as ExecutionContext) };
  };
  const send = async (body: unknown, tok?: string, ip?: string) =>
    post({ token: tok ?? (await token(clock.now)), body: typeof body === "string" ? body : JSON.stringify(body), ...(ip ? { ip } : {}) }).response;
  return { app, env, db, raw, clock, groqBodies, aiInputs, post, send, flush: () => Promise.all(pending), store };
}
export const bodyOf = (res: Response) => res.json() as Promise<Record<string, unknown>>;
