// Whole-server properties over the real tools with a recording file system.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fc, test } from "@fast-check/vitest";
import { call, connectedClient } from "./helpers/client.ts";
import { insideAllowlist } from "./helpers/allowlist.ts";
import { ANY_CALL, HOSTILE_SPLIT, LINES, PII_TEXT, VALID_CALL, type ToolCall } from "./helpers/generators.ts";
import { SENTINEL, realLikeDeps, realLikeFs } from "./helpers/real-like-fs.ts";
import { leaks } from "./helpers/scan.ts";
const NUM_RUNS = 120;
let stderr: string[] = [];
beforeEach(() => {
  stderr = [];
  vi.spyOn(console, "error").mockImplementation((...parts: unknown[]) => void stderr.push(parts.map(String).join(" ")));
});
afterAll(() => vi.restoreAllMocks());
const DETERMINISTIC = VALID_CALL.filter((c) => c.name !== "keen_engine_version");
describe("P45 · R2.3, R3.2, R3.6, R6.4 tools are deterministic and stateless", () => {
  test.prop({ call: DETERMINISTIC, before: fc.array(VALID_CALL, { maxLength: 4 }) }, { numRuns: NUM_RUNS })(
    "same result twice, after other calls, and on a fresh server",
    async ({ call: c, before }: { call: ToolCall; before: ToolCall[] }) => {
      const used = await connectedClient(realLikeDeps());
      for (const other of before) await call(used, other.name, other.args);
      const first = await call(used, c.name, c.args);
      const second = await call(used, c.name, c.args);
      const fresh = await call(await connectedClient(realLikeDeps()), c.name, c.args);
      expect(second).toEqual(first);
      expect(fresh).toEqual(first);
    },
  );
});
describe("P46 · R1.7, R1.8, R2.2, R3.1 no tool output carries unredacted PII", () => {
  const TEXT_CALL = fc.oneof(
    LINES.chain((lines) => fc.constantFrom("en", "hi", "ta").map((lang) => ({ name: "analyze_transcript", args: { lines, lang } }))),
    PII_TEXT.map((text) => ({ name: "redact_text", args: { text } })),
    LINES.map((lines) => ({ name: "redact_text", args: { lines } })),
    PII_TEXT.map((phrase) => ({ name: "propose_lexicon_phrase", args: { type: "URGENCY_THREAT", list: "en", phrase } })),
  );
  test.prop({ call: TEXT_CALL }, { numRuns: NUM_RUNS })("no digit run and no identifier in any result or log line", async ({ call: c }: { call: ToolCall }) => {
    const client = await connectedClient(realLikeDeps());
    const result = await client.callTool({ name: c.name, arguments: c.args });
    expect(leaks(result.structuredContent)).toEqual([]);
    if (result.isError === true) expect(leaks(result.content)).toEqual([]);
    expect(stderr.filter((line) => leaks(line).length > 0)).toEqual([]);
  });
});
describe("P46 regression: the diff hunk header (seed 887507041, 29 Nov 2026)", () => {
  it("passes the leak scan for the shrunk counterexample, and the header is the only exemption", async () => {
    const client = await connectedClient(realLikeDeps());
    const out = await client.callTool({ name: "propose_lexicon_phrase", arguments: { type: "URGENCY_THREAT", list: "en", phrase: "my" } });
    const { diff } = out.structuredContent as { diff: string };
    expect(diff).toMatch(/^@@ -\d+,\d+ \+\d+,\d+ @@$/m);
    expect(leaks(out.structuredContent)).toEqual([]);
    expect(leaks({ diff: "@@ -1,1 +1,1 @@\n+call 9876543210" })).toEqual(["digit-run"]);
    expect(leaks({ diff: "x @@ -110,7 +110,8 @@ y" })).toEqual(["identifier"]);
  });
});
describe("P47 · R4.2, R4.3, R5.6 no tool reads heldout, all or outside the allowlist", () => {
  test.prop({ call: ANY_CALL, split: HOSTILE_SPLIT }, { numRuns: NUM_RUNS })(
    "every fs call is inside the allowlist and no sentinel is returned",
    async ({ call: c, split }: { call: ToolCall; split: string }) => {
      const fs = realLikeFs();
      const client = await connectedClient(realLikeDeps(fs));
      for (const next of [c, { name: "run_corpus_eval", args: { split } }]) {
        const out = await call(client, next.name, next.args);
        expect(out.text).not.toContain(SENTINEL);
      }
      for (const entry of fs.calls) expect(insideAllowlist(entry.path), `${entry.op} ${entry.path}`).toBe(true);
    },
  );
});
describe("P49 · R1.4, R1.6 any arguments give a result or a protocol error, never a crash", () => {
  const MARK = "ZQXMARK";
  const marked = (value: unknown): unknown => {
    if (typeof value === "string") return `${MARK}${value}`;
    if (Array.isArray(value)) return value.map(marked);
    if (value !== null && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [`${MARK}${k}`, marked(v)]));
    }
    return value;
  };
  const JSON_VALUE = fc.jsonValue().map(marked);
  const ARGS = fc.oneof(
    JSON_VALUE,
    fc.dictionary(fc.string({ maxLength: 8 }).map((k) => `${MARK}${k}`), JSON_VALUE, { maxKeys: 4 }),
    fc.record({ text: JSON_VALUE, lines: JSON_VALUE, split: JSON_VALUE, stage: JSON_VALUE, lang: JSON_VALUE, type: JSON_VALUE, list: JSON_VALUE, phrase: JSON_VALUE }, { requiredKeys: [] }),
  );
  const NAMES = fc.constantFrom("analyze_transcript", "redact_text", "list_signal_types", "explain_stage", "run_corpus_eval", "propose_lexicon_phrase", "keen_engine_version");
  test.prop({ name: NAMES, args: ARGS }, { numRuns: 200 })("the call settles, errors hold no argument, and the next call works", async ({ name, args }: { name: string; args: unknown }) => {
    const client = await connectedClient(realLikeDeps());
    let failure = "";
    try {
      const out = await client.callTool({ name, arguments: args as Record<string, unknown> });
      if (out.isError === true) failure = JSON.stringify(out.content);
    } catch (error) {
      failure = String(error);
    }
    expect(failure).not.toContain(MARK);
    expect(stderr.join("\n")).not.toContain(MARK);
    const next = await call(client, "list_signal_types", {});
    expect(next.isError).toBe(false);
  });
});
