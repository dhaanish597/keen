import { describe, expect, it } from "vitest";
import { ENGINE_VERSION, initialState, step } from "@keen/engine";
import { configHash } from "../src/config-hash.ts";
import { realDeps } from "../src/deps.ts";
import { replayLines } from "../src/replay.ts";
import { REFUSALS } from "../src/result.ts";
import { ScriptSchema } from "../../../scripts/lib/corpus-schema.mjs";
import { scoreScript, simulateScript } from "../../../scripts/lib/eval-metrics.mjs";
import { call, connectedClient } from "./helpers/client.ts";
const LINES = [
  "This is the Cyber Crime Branch calling about your parcel.",
  "You are under investigation, do not tell anyone and do not cut the call.",
  "Transfer the money to the safe account now.",
];
describe("analyze_transcript", () => {
  it("returns the documented fields", async () => {
    const deps = realDeps();
    const out = await call(await connectedClient(deps), "analyze_transcript", { lines: LINES, lang: "en" });
    expect(out.isError).toBe(false);
    expect(Object.keys(out.data ?? {}).sort()).toEqual(
      ["configSha256", "degraded", "engineVersion", "lang", "provider", "redacted", "trace", "verdict"],
    );
    expect(out.data).toMatchObject({ engineVersion: ENGINE_VERSION, provider: "lexicon", degraded: true, lang: "en" });
    const files = deps.repo.lexiconFiles();
    expect(out.data?.configSha256).toBe(configHash(files ?? []));
  });
  it("works without a checkout, with a null configuration hash", async () => {
    const out = await call(await connectedClient(), "analyze_transcript", { lines: LINES, lang: "en" });
    expect(out.data?.configSha256).toBeNull();
    expect((out.data?.verdict as { stage: number }).stage).toBe(5);
  });
  it("refuses empty input as invalid and long input as too_long", async () => {
    const client = await connectedClient();
    expect((await call(client, "analyze_transcript", { lines: [], lang: "en" })).text).toBe(REFUSALS.invalid);
    expect((await call(client, "analyze_transcript", { lines: [""], lang: "en" })).text).toBe(REFUSALS.invalid);
    const many = Array.from({ length: 201 }, () => "hello");
    expect((await call(client, "analyze_transcript", { lines: many, lang: "en" })).text).toBe(REFUSALS.too_long);
    const wide = [{ text: "x".repeat(501) }];
    expect((await call(client, "analyze_transcript", { lines: wide, lang: "en" })).text).toBe(REFUSALS.too_long);
    const total = Array.from({ length: 101 }, () => "x".repeat(500));
    expect((await call(client, "analyze_transcript", { lines: total, lang: "en" })).text).toBe(REFUSALS.too_long);
  });
  it("describes itself as synthetic or redacted text only", async () => {
    const { tools } = await (await connectedClient()).listTools();
    expect(tools.find((t) => t.name === "analyze_transcript")?.description).toMatch(/synthetic or already redacted text only/i);
  });
  it("gives the same answer twice and after other calls", async () => {
    const client = await connectedClient();
    const first = await call(client, "analyze_transcript", { lines: LINES, lang: "ta" });
    await call(client, "redact_text", { text: "9876543210" });
    const second = await call(client, "analyze_transcript", { lines: LINES, lang: "ta" });
    expect(second.text).toBe(first.text);
  });
});
describe("replayLines against the evaluator on every train script", () => {
  const lines = realDeps().repo.splitLines("train") ?? [];
  const scripts = lines.map((l) => ScriptSchema.parse(JSON.parse(l.raw)));
  it("reads the train split", () => {
    expect(scripts.length).toBeGreaterThan(40);
  });
  it.each(scripts.map((s) => [s.id, s] as const))("%s matches simulateScript", (_id, script) => {
    const expected = simulateScript(script, { initialState, step });
    const actual = replayLines(script.turns.map((t) => t.text), script.lang);
    expect(actual.trace.map((r) => [r.stage, r.risk, r.events])).toEqual(expected.map((r) => [r.stage, r.risk, r.events]));
    expect(scoreScript(script, expected).maxStage).toBe(actual.verdict.stage);
  });
});
