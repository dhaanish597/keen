import { describe, expect, it, vi } from "vitest";
import { createWorkersAiClient } from "../../src/ai/workers-ai.ts";
import type { AiRunner } from "../../src/ai/workers-ai.ts";
import type { PromptMessage } from "../../src/ai/types.ts";
const MODEL = "@cf/openai/gpt-oss-20b";
const messages: readonly PromptMessage[] = [
  { role: "system", content: "SYSTEM" },
  { role: "user", content: "<transcript lang=\"en\">\n[u1] hello\n</transcript>" },
];
// The shape recorded in D39: an OpenAI chat.completion object.
const output = (content: unknown): unknown => ({
  id: "chatcmpl-1",
  object: "chat.completion",
  model: MODEL,
  choices: [{ index: 0, message: { role: "assistant", content, reasoning_content: "thinking" }, finish_reason: "stop" }],
  usage: { prompt_tokens: 1827, completion_tokens: 251, total_tokens: 2078, neurons: 40 },
});
const live = (): AbortSignal => new AbortController().signal;
const client = (run: AiRunner["run"]) => createWorkersAiClient({ ai: { run }, model: MODEL });
describe("createWorkersAiClient", () => {
  it("identifies itself", () => {
    const c = client(vi.fn());
    expect([c.id, c.model]).toEqual(["workers_ai", MODEL]);
  });
  it("R4.2 sends messages with the confirmed options and reads message.content", async () => {
    const run = vi.fn<AiRunner["run"]>(async () => output('{"signals":[]}'));
    const signal = live();
    expect(await client(run).complete(messages, signal)).toEqual({ ok: true, text: '{"signals":[]}' });
    expect(run).toHaveBeenCalledWith(
      MODEL,
      { messages, temperature: 0, max_tokens: 1024, response_format: { type: "json_object" }, reasoning_effort: "low" },
      { signal },
    );
  });
  it("never reads reasoning_content as the answer", async () => {
    expect(await client(async () => output(null)).complete(messages, live())).toEqual({ ok: false, kind: "bad_shape" });
  });
  it.each([
    ["a string", "text"],
    ["null", null],
    ["no choices", { choices: [] }],
    ["the older response field", { response: '{"signals":[]}' }],
  ])("R4.5 maps %s to bad_shape", async (_name, value) => {
    expect(await client(async () => value).complete(messages, live())).toEqual({ ok: false, kind: "bad_shape" });
  });
  it("R4.5 maps a thrown binding error to network, without keeping its message", async () => {
    const result = await client(async () => {
      throw new Error("internal: caller said hello");
    }).complete(messages, live());
    expect(result).toEqual({ ok: false, kind: "network" });
  });
  it("maps a free-allocation error to rate_limited so the router cools it", async () => {
    const result = await client(async () => {
      throw new Error("4006: you have used up your daily free allocation of 10,000 neurons");
    }).complete(messages, live());
    expect(result).toEqual({ ok: false, kind: "rate_limited" });
  });
  it("R4.2 a run that never settles is cut by the signal", async () => {
    const hang = (): Promise<unknown> => new Promise(() => {});
    expect(await client(hang).complete(messages, AbortSignal.timeout(20))).toEqual({ ok: false, kind: "timeout" });
  });
  it("R4.2 a binding that rejects on abort is a timeout", async () => {
    const run: AiRunner["run"] = async (_m, _i, options) => {
      throw options?.signal?.reason;
    };
    expect(await client(run).complete(messages, AbortSignal.abort())).toEqual({ ok: false, kind: "timeout" });
  });
});
