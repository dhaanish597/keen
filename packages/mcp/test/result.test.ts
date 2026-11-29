import { describe, expect, it } from "vitest";
import { REFUSALS, ok, refuse } from "../src/result.ts";
describe("tool results", () => {
  it("ok puts the data in structuredContent and one text block", () => {
    const result = ok({ a: 1, b: ["x"] });
    expect(result.structuredContent).toEqual({ a: 1, b: ["x"] });
    expect(result.content).toEqual([{ type: "text", text: '{"a":1,"b":["x"]}' }]);
    expect(result.isError).toBeUndefined();
  });
  it("refuse answers with the fixed sentence and isError", () => {
    for (const key of Object.keys(REFUSALS) as (keyof typeof REFUSALS)[]) {
      const result = refuse(key);
      expect(result.isError).toBe(true);
      expect(result.content).toEqual([{ type: "text", text: REFUSALS[key] }]);
    }
  });
  it("the heldout refusal names the three-run rule", () => {
    expect(REFUSALS.heldout).toMatch(/three/);
    expect(REFUSALS.heldout).toMatch(/scripts\/eval\.mjs/);
  });
  it("refusal sentences contain no digit runs and no placeholders", () => {
    for (const sentence of Object.values(REFUSALS)) {
      expect(sentence).not.toMatch(/\d{6,}|\{|\$/);
    }
  });
});
