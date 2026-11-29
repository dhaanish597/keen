import { describe, expect, it, vi } from "vitest";
import { createProviders } from "../../src/ai/providers.ts";
const ai = { run: vi.fn(async () => ({ choices: [{ message: { content: "{}" } }] })) };
const fetchStub = vi.fn<typeof fetch>();
describe("createProviders", () => {
  it("R4.1 orders Groq before Workers AI", () => {
    const providers = createProviders({ GROQ_API_KEY: "k", AI: ai as never }, fetchStub);
    expect(providers.map((p) => [p.id, p.model])).toEqual([
      ["groq", "openai/gpt-oss-20b"],
      ["workers_ai", "@cf/openai/gpt-oss-20b"],
    ]);
  });
  it.each([[undefined], [""], ["   "]])("R4.6 skips Groq when GROQ_API_KEY is %j", (key) => {
    const providers = createProviders({ GROQ_API_KEY: key, AI: ai as never }, fetchStub);
    expect(providers.map((p) => p.id)).toEqual(["workers_ai"]);
  });
  it("skips Workers AI when there is no AI binding", () => {
    expect(createProviders({ GROQ_API_KEY: "k" }, fetchStub).map((p) => p.id)).toEqual(["groq"]);
  });
  it("is empty when nothing is configured, and never calls out while building", () => {
    expect(createProviders({}, fetchStub)).toEqual([]);
    expect(fetchStub).not.toHaveBeenCalled();
    expect(ai.run).not.toHaveBeenCalled();
  });
});
