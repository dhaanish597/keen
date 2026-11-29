import { describe, expect, it } from "vitest";
import { REFUSALS } from "../src/result.ts";
import { call, connectedClient } from "./helpers/client.ts";
const TOOLS = ["keen_engine_version", "redact_text"];
describe("redact_text", () => {
  it("is listed with the other registered tools", async () => {
    const { tools } = await (await connectedClient()).listTools();
    expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(TOOLS));
    const tool = tools.find((t) => t.name === "redact_text");
    expect(tool?.annotations?.readOnlyHint).toBe(true);
  });
  it("redacts the text form and counts tokens", async () => {
    const out = await call(await connectedClient(), "redact_text", {
      text: "Send it to asha@example.com or ravi@okbank, PAN ABCDE1234F, call 9876543210.",
    });
    expect(out.isError).toBe(false);
    expect(out.data?.redacted).toBe("Send it to [EMAIL] or [UPI], PAN [PAN], call [NUM].");
    expect(out.data?.tokens).toEqual({ NUM: 1, CARD: 0, UPI: 1, EMAIL: 1, PAN: 1, IFSC: 0 });
  });
  it("redacts the lines form with a number split across lines", async () => {
    const out = await call(await connectedClient(), "redact_text", { lines: ["my number is 98765", "43210 thanks"] });
    const redacted = out.data?.redacted as string[];
    expect(redacted.join(" ")).not.toMatch(/\d{5}/);
    expect((out.data?.tokens as Record<string, number>).NUM).toBeGreaterThanOrEqual(1);
  });
  it("does not count a token that was already in the input", async () => {
    const out = await call(await connectedClient(), "redact_text", { text: "already [NUM] here" });
    expect((out.data?.tokens as Record<string, number>).NUM).toBe(0);
  });
  it("refuses neither or both of text and lines, with the fixed sentence", async () => {
    const client = await connectedClient();
    for (const args of [{}, { text: "a", lines: ["b"] }, { lines: [] }]) {
      const out = await call(client, "redact_text", args);
      expect(out.isError).toBe(true);
      expect(out.text).toBe(REFUSALS.invalid);
    }
  });
  it("refuses more than 200 lines or 50,000 characters", async () => {
    const client = await connectedClient();
    const many = await call(client, "redact_text", { lines: Array.from({ length: 201 }, () => "hi") });
    const long = await call(client, "redact_text", { text: "x".repeat(50_001) });
    const wide = await call(client, "redact_text", { lines: ["x".repeat(30_000), "y".repeat(20_001)] });
    for (const out of [many, long, wide]) expect(out.text).toBe(REFUSALS.too_long);
  });
  it("does not echo a rejected argument", async () => {
    const out = await call(await connectedClient(), "redact_text", { text: 12345678 });
    expect(out.isError).toBe(true);
    expect(out.text).not.toContain("12345678");
  });
});
