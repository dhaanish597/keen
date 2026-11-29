import { describe, expect, it, vi } from "vitest";
import { createGroqClient } from "../../src/ai/groq.ts";
import type { PromptMessage } from "../../src/ai/types.ts";
const KEY = "gsk_test_key_value_123";
const messages: readonly PromptMessage[] = [
  { role: "system", content: "SYSTEM" },
  { role: "user", content: "<transcript lang=\"en\">\n[u1] hello\n</transcript>" },
];
const chat = (content: unknown): Response =>
  Response.json({ choices: [{ message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
function client(fetchImpl: typeof fetch) {
  return createGroqClient({ fetch: fetchImpl, apiKey: KEY, model: "openai/gpt-oss-20b" });
}
const live = (): AbortSignal => new AbortController().signal;
describe("createGroqClient", () => {
  it("identifies itself", () => {
    const c = client(vi.fn());
    expect([c.id, c.model]).toEqual(["groq", "openai/gpt-oss-20b"]);
  });
  it("sends the documented request and returns the message text", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => chat('{"signals":[]}'));
    const result = await client(fetchMock).complete(messages, live());
    expect(result).toEqual({ ok: true, text: '{"signals":[]}' });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(init?.method).toBe("POST");
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${KEY}`);
    expect(headers.get("content-type")).toBe("application/json");
    expect(JSON.parse(String(init?.body))).toEqual({
      model: "openai/gpt-oss-20b",
      messages,
      response_format: { type: "json_object" },
      temperature: 0,
      max_completion_tokens: 768,
      reasoning_effort: "low",
    });
  });
  it("R11.2 the key appears only in the Authorization header", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => chat("{}"));
    await client(fetchMock).complete(messages, live());
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).not.toContain(KEY);
    expect(String(init?.body)).not.toContain(KEY);
    const headers = new Headers(init?.headers);
    for (const [name, value] of headers) if (name !== "authorization") expect(value).not.toContain(KEY);
  });
  it("R4.4 maps 429 to rate_limited with retry-after seconds", async () => {
    const res = new Response("{}", { status: 429, headers: { "retry-after": "12" } });
    expect(await client(async () => res).complete(messages, live())).toEqual({ ok: false, kind: "rate_limited", retryAfterS: 12 });
  });
  it.each([[null], ["soon"], ["-3"], [""]])("R4.4 429 with retry-after %j has no retryAfterS", async (header) => {
    const res = new Response("{}", { status: 429, headers: header === null ? {} : { "retry-after": header } });
    expect(await client(async () => res).complete(messages, live())).toEqual({ ok: false, kind: "rate_limited" });
  });
  it.each([500, 502, 503, 400, 401])("R4.5 maps HTTP %i to http_error", async (status) => {
    const res = new Response("{}", { status });
    expect(await client(async () => res).complete(messages, live())).toEqual({ ok: false, kind: "http_error" });
  });
  it("R4.5 maps a thrown error to network", async () => {
    const result = await client(async () => {
      throw new TypeError(`connect failed ${KEY}`);
    }).complete(messages, live());
    expect(result).toEqual({ ok: false, kind: "network" });
  });
  it("R4.2 maps an abort to timeout", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock: typeof fetch = async (_url, init) => {
      throw init?.signal?.reason ?? new DOMException("aborted", "AbortError");
    };
    expect(await client(fetchMock).complete(messages, controller.signal)).toEqual({ ok: false, kind: "timeout" });
  });
  it("R4.2 a fetch that ignores the signal is still cut off", async () => {
    const never: typeof fetch = () => new Promise<Response>(() => {});
    const result = await client(never).complete(messages, AbortSignal.timeout(20));
    expect(result).toEqual({ ok: false, kind: "timeout" });
  });
  it.each([
    ["a body that is not JSON", () => new Response("<html>")],
    ["no choices", () => Response.json({ choices: [] })],
    ["null content", () => chat(null)],
    ["wrong content type", () => chat(42)],
  ])("R4.5 maps %s to bad_shape", async (_name, make) => {
    expect(await client(async () => make()).complete(messages, live())).toEqual({ ok: false, kind: "bad_shape" });
  });
});
