import { describe, expect, it } from "vitest";
import { EXPLANATION_KEYS, LANGUAGE_LISTS, LexiconFileSchema, SIGNAL_TYPES, STAGE_OF } from "@keen/engine";
import weights from "../../engine/lexicon/weights.json" with { type: "json" };
import pending from "../../engine/locales/pending.json" with { type: "json" };
import { realDeps } from "../src/deps.ts";
import { call, connectedClient } from "./helpers/client.ts";
interface SignalRow {
  type: string; stage: number; stageLabelKey: string | null; explanationKey: string;
  phraseCounts: Record<string, number>; review: Record<string, string>; version: number;
}
describe("list_signal_types", () => {
  it("lists the 11 types with stage from STAGE_OF and valid keys", async () => {
    const out = await call(await connectedClient(), "list_signal_types", {});
    const rows = out.data?.signals as SignalRow[];
    expect(rows.map((r) => r.type)).toEqual([...SIGNAL_TYPES]);
    for (const row of rows) {
      expect(row.stage).toBe(STAGE_OF[row.type as keyof typeof STAGE_OF]);
      expect(EXPLANATION_KEYS as readonly string[]).toContain(row.explanationKey);
      expect(row.stageLabelKey).toBe(row.stage === 0 ? null : `stage.${row.stage}.plain`);
    }
    expect(rows.find((r) => r.type === "LEGIT_MARKER")?.explanationKey).toBe("explain.legit");
  });
  it("counts phrases per list and carries review marks from the lexicon files", async () => {
    const out = await call(await connectedClient(), "list_signal_types", {});
    const repo = realDeps().repo;
    for (const row of out.data?.signals as SignalRow[]) {
      const file = LexiconFileSchema.parse(JSON.parse(repo.lexiconFile(row.type) ?? "null"));
      for (const list of LANGUAGE_LISTS) expect(row.phraseCounts[list]).toBe(file.phrases[list].length);
      expect(row.review).toEqual(file.review ?? {});
      expect(row.version).toBe(file.version);
    }
  });
  it("needs no checkout", async () => {
    const out = await call(await connectedClient(), "list_signal_types", {});
    expect(out.isError).toBe(false);
  });
});
describe("explain_stage", () => {
  it("stage 3 fires the cut-in and the taar but not the keen", async () => {
    const out = await call(await connectedClient(), "explain_stage", { stage: 3 });
    expect(out.data?.fires).toEqual({ cutIn: true, taar: true, keen: false });
    expect(out.data?.raisedBy).toEqual(["ISOLATION_DEMAND"]);
  });
  it("stage 5 fires all three and lists the three extraction types", async () => {
    const out = await call(await connectedClient(), "explain_stage", { stage: 5 });
    expect(out.data?.fires).toEqual({ cutIn: true, taar: true, keen: true });
    expect(out.data?.raisedBy).toEqual(["CREDENTIAL_REQUEST", "REMOTE_ACCESS", "PAYMENT_DEMAND"]);
  });
  it("stage 0 fires nothing and has no label", async () => {
    const out = await call(await connectedClient(), "explain_stage", { stage: 0 });
    expect(out.data?.fires).toEqual({ cutIn: false, taar: false, keen: false });
    expect(out.data?.plain).toBeNull();
    expect(out.data?.raisedBy).toEqual([]);
  });
  it("thresholds equal weights.json", async () => {
    const out = await call(await connectedClient(), "explain_stage", { stage: 4 });
    expect(out.data?.thresholds).toEqual(weights.thresholds);
  });
  it("gives the plain label in three languages and lists pending ones from pending.json", async () => {
    const client = await connectedClient();
    for (const stage of [1, 2, 3, 4, 5]) {
      const out = await call(client, "explain_stage", { stage });
      const plain = out.data?.plain as { en: string; hi: string; ta: string; pending: string[] };
      expect(plain.en.length).toBeGreaterThan(0);
      expect(plain.hi.length).toBeGreaterThan(0);
      expect(plain.ta.length).toBeGreaterThan(0);
      const expected = (["en", "hi", "ta"] as const).filter((l) => (pending as string[]).includes(`${l}.stage.${stage}.plain`));
      expect(plain.pending).toEqual(expected);
    }
  });
  it("rejects a stage outside 0 to 5 without echoing it", async () => {
    const out = await call(await connectedClient(), "explain_stage", { stage: 987654 });
    expect(out.isError).toBe(true);
    expect(out.text).not.toContain("987654");
  });
});
