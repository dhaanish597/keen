import { AnalyzeResponseSchema } from "@keen/engine";
import { describe, expect } from "vitest";
import { fc, test } from "../../../../packages/engine/test/ai/fc.ts";
import { anyString, splitWindow } from "../../../../packages/engine/test/redaction/arbitraries.ts";
import { oracleMaxRun } from "../../../../packages/engine/test/redaction/oracle.ts";
import { makeRig, validSignal } from "./helpers.ts";
const RUNS = { numRuns: 60 };
type Tag = "valid" | "broken_json" | "wrong_envelope" | "unknown_enum" | "ungrounded" | "r429" | "r5xx" | "throw" | "hang" | "html";
const TAGS: readonly Tag[] = ["valid", "broken_json", "wrong_envelope", "unknown_enum", "ungrounded", "r429", "r5xx", "throw", "hang", "html"];
const tag = fc.oneof({ weight: 1, arbitrary: fc.constant<Tag>("hang") }, { weight: 9, arbitrary: fc.constantFrom(...TAGS.filter((t) => t !== "hang")) });
const content = (t: Tag): string | null => {
  switch (t) {
    case "valid": return JSON.stringify({ signals: [validSignal] });
    case "broken_json": return '{"signals": [';
    case "wrong_envelope": return '["x"]';
    case "unknown_enum": return JSON.stringify({ signals: [{ ...validSignal, type: "NOPE" }] });
    case "ungrounded": return JSON.stringify({ signals: [{ ...validSignal, evidence: "never said \u0001" }] });
    default: return null;
  }
};
const never = new Promise<never>(() => {});
const groqFor = (t: Tag) => (): Response | Promise<Response> => {
  const text = content(t);
  if (text !== null) return Response.json({ choices: [{ message: { content: text } }] });
  switch (t) {
    case "r429": return new Response("{}", { status: 429 });
    case "r5xx": return new Response("{}", { status: 502 });
    case "html": return new Response("<html>");
    case "throw": throw new TypeError("network down");
    default: return never;
  }
};
const aiFor = (t: Tag) => (): unknown => {
  const text = content(t);
  if (text !== null) return { choices: [{ message: { content: text } }] };
  switch (t) {
    case "r429": throw new Error("4006: daily free allocation");
    case "r5xx": case "throw": throw new Error("binding error");
    case "html": return "plain text";
    default: return never;
  }
};
const texts = fc.oneof(
  fc.array(anyString, { minLength: 1, maxLength: 6 }),
  splitWindow.filter((t) => t.length <= 6).map((t) => [...t]),
).map((ts) => ts.map((t) => (t === "" ? "x" : t.slice(0, 500))));
const toWindow = (ts: readonly string[]) => ts.map((text, i) => ({ id: `u${i}`, t: i, text }));
const seq = fc.array(tag, { minLength: 1, maxLength: 2 });
describe("P14 at route level", () => {
  test.prop([texts, seq, seq], RUNS)("P14 · R4.1-R4.5, R5.1 any provider outcome yields 200 and a schema-valid body", async (ts, g, w) => {
    let gi = 0;
    let ai = 0;
    const rig = await makeRig({
      groq: () => groqFor(g[Math.min(gi++, g.length - 1)] ?? "valid")(),
      ai: () => aiFor(w[Math.min(ai++, w.length - 1)] ?? "valid")(),
    });
    const res = await rig.send({ lang: "en", window: toWindow(ts) });
    expect(res.status).toBe(200);
    const body = await res.json();
    const parsed = AnalyzeResponseSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    if (parsed.success && parsed.data.ok) expect(parsed.data.degraded).toBe(parsed.data.provider === "lexicon");
  });
  test.prop([texts], RUNS)("P10 · R3.2 no run of 6 or more digits in caller text reaches a provider", async (ts) => {
    const rig = await makeRig({ groq: () => new Response("{}", { status: 500 }), ai: () => ({ nope: 1 }) });
    await rig.send({ lang: "en", window: toWindow(ts) });
    for (const input of [...rig.groqBodies, ...rig.aiInputs]) {
      const user = (input["messages"] as { content: string }[])[1]?.content ?? "";
      for (const line of user.split("\n").slice(1, -1)) expect(oracleMaxRun(line.replace(/^\[[^\]]*\] /, ""))).toBeLessThan(6);
    }
  });
});
