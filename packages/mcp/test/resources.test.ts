import { describe, expect, it } from "vitest";
import { ENGINE_CONFIG, SIGNAL_TYPES, STAGE_FIVE_TYPES, STAGE_OF } from "@keen/engine";
import { call, connectedClient } from "./helpers/client.ts";
async function read(uri: string): Promise<Record<string, unknown>> {
  const client = await connectedClient();
  const result = await client.readResource({ uri });
  const first = result.contents[0];
  expect(first?.uri).toBe(uri);
  expect(first?.mimeType).toBe("application/json");
  return JSON.parse(String((first as { text?: string }).text)) as Record<string, unknown>;
}
describe("resources", () => {
  it("lists keen://signals and keen://lexicon, and the per-type template", async () => {
    const client = await connectedClient();
    const { resources } = await client.listResources();
    expect(resources.map((r) => r.uri)).toEqual(expect.arrayContaining(["keen://signals", "keen://lexicon", ...SIGNAL_TYPES.map((t) => `keen://lexicon/${t}`)]));
    const { resourceTemplates } = await client.listResourceTemplates();
    expect(resourceTemplates.map((t) => t.uriTemplate)).toContain("keen://lexicon/{type}");
  });
  it("keen://signals holds the enum with stage, keys and the stage-5 flag", async () => {
    const data = await read("keen://signals");
    const rows = data.signals as { type: string; stage: number; stageLabelKey: string | null; explanationKey: string; stageFive: boolean }[];
    expect(rows.map((r) => r.type)).toEqual([...SIGNAL_TYPES]);
    for (const row of rows) {
      expect(row.stage).toBe(STAGE_OF[row.type as keyof typeof STAGE_OF]);
      expect(row.stageFive).toBe((STAGE_FIVE_TYPES as readonly string[]).includes(row.type));
    }
  });
  it("keen://lexicon summarises every type and matches the compiled phrase count", async () => {
    const data = await read("keen://lexicon");
    const rows = data.types as { type: string; version: number; phraseCounts: Record<string, number>; review: Record<string, string>; trainSources: number }[];
    expect(rows.map((r) => r.type)).toEqual([...SIGNAL_TYPES]);
    const total = rows.reduce((sum, r) => sum + Object.values(r.phraseCounts).reduce((a, b) => a + b, 0), 0);
    expect(total).toBe(ENGINE_CONFIG.lexicon.phraseCount);
    for (const row of rows) expect(row.trainSources).toBeGreaterThanOrEqual(0);
  });
  it("keen://lexicon/{type} returns one type with its phrases", async () => {
    const data = await read("keen://lexicon/ISOLATION_DEMAND");
    expect(data.type).toBe("ISOLATION_DEMAND");
    const phrases = data.phrases as Record<string, string[]>;
    expect(phrases.en?.length).toBeGreaterThan(0);
    expect(Object.keys(phrases).sort()).toEqual(["en", "hi", "hinglish", "ta", "tanglish"]);
  });
  it("an unknown type is a not-found error that does not echo the type", async () => {
    const client = await connectedClient();
    const failure = await client.readResource({ uri: "keen://lexicon/SECRETTYPE" }).then(() => null, (e: unknown) => String(e));
    expect(failure).not.toBeNull();
    expect(failure).toMatch(/not found/i);
    expect(failure).not.toContain("SECRETTYPE");
  });
  it("reads are deterministic", async () => {
    expect(JSON.stringify(await read("keen://lexicon"))).toBe(JSON.stringify(await read("keen://lexicon")));
    expect((await call(await connectedClient(), "list_signal_types", {})).isError).toBe(false);
  });
});
