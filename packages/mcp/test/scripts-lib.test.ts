// R4.4: the evaluator helpers are typed through scripts/lib/*.d.mts, so keen-mcp can import
// the same code that scripts/eval.mjs runs. This file fails `tsc` if a declaration is wrong.
import { describe, expect, expectTypeOf, it } from "vitest";
import { initialState, step } from "@keen/engine";
import { ScriptSchema, type Script } from "../../../scripts/lib/corpus-schema.mjs";
import { aggregate, scoreScript, simulateScript, type Score, type TraceRow } from "../../../scripts/lib/eval-metrics.mjs";
const SCRIPT: Script = {
  id: "digital_arrest-en-99",
  family: "digital_arrest",
  lang: "en",
  script: "latin",
  label: "scam",
  turns: [
    { speaker: "caller", text: "This is the cyber crime branch.", t: 0 },
    { speaker: "caller", text: "Do not tell anyone about this call.", t: 5 },
  ],
  stage_marks: [],
  money_turn: 1,
  review: "pending",
};
describe("evaluator helper types", () => {
  it("ScriptSchema parses a script and yields the Script type", () => {
    const parsed = ScriptSchema.safeParse(SCRIPT);
    expect(parsed.success).toBe(true);
    if (parsed.success) expectTypeOf(parsed.data).toEqualTypeOf<Script>();
  });
  it("simulateScript, scoreScript and aggregate chain with their types", () => {
    const rows = simulateScript(SCRIPT, { initialState, step });
    expectTypeOf(rows).toEqualTypeOf<TraceRow[]>();
    const score = scoreScript(SCRIPT, rows);
    expectTypeOf(score).toEqualTypeOf<Score>();
    const metrics = aggregate([score]);
    expect(metrics.overall.scam.n).toBe(1);
    expectTypeOf(metrics.overall.scam.recall).toEqualTypeOf<number | null>();
  });
});
