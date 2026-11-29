import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../src/config-hash.ts";
import { realDeps } from "../src/deps.ts";
import { createRepoReader } from "../src/repo-reader.ts";
import { REFUSALS } from "../src/result.ts";
import { DATA, LEX, ROOT } from "./helpers/allowlist.ts";
import { call, connectedClient } from "./helpers/client.ts";
import { createFakeFs } from "./helpers/fake-fs.ts";
const DOCS = join(import.meta.dirname, "..", "..", "..", "docs", "eval");
const SCRIPT = JSON.stringify({
  id: "tech_support-en-90", family: "tech_support", lang: "en", script: "latin", label: "scam",
  turns: [
    { speaker: "caller", text: "hello this is technical support", t: 0 },
    { speaker: "user", text: "okay", t: 3 },
    { speaker: "caller", text: "do not tell anyone about this call", t: 6 },
    { speaker: "caller", text: "install the app so I can see your screen", t: 9 },
  ],
  stage_marks: [], money_turn: 3, review: "pending",
});
function fixtureFs(manifestSha: string, extraLines: string[] = []) {
  const lines = [SCRIPT, ...extraLines];
  const raw = `${lines.join("\n")}\n`;
  const sha = sha256Hex([...lines].sort().join("\n"));
  const manifest = JSON.stringify({ splits: { train: { count: lines.length, sha256: manifestSha === "ok" ? sha : manifestSha }, dev: { count: 0, sha256: "x" } } });
  return createFakeFs({
    [`${LEX}/ACCUSATION.json`]: "{}",
    [`${DATA}/train/tech.jsonl`]: raw,
    [`${DATA}/dev/tech.jsonl`]: "",
    [`${DATA}/heldout/tech.jsonl`]: "NEVER",
    [`${DATA}/all/tech.jsonl`]: "NEVER",
    [`${DATA}/split-manifest.json`]: manifest,
  });
}
function clientOver(fs: ReturnType<typeof createFakeFs>) {
  return connectedClient({ repo: createRepoReader(ROOT, fs) });
}
describe("run_corpus_eval on the real repository", () => {
  it("dev metrics equal docs/eval/dev.json at the same configuration hash", async () => {
    const out = await call(await connectedClient(realDeps()), "run_corpus_eval", { split: "dev" });
    const dev = JSON.parse(readFileSync(join(DOCS, "dev.json"), "utf8")) as Record<string, unknown> & { records: Record<string, unknown>[] };
    expect(out.data?.dataSha256).toBe(dev.dataSha256);
    expect(out.data?.scripts).toBe(dev.scripts);
    expect(out.data?.manifestMatch).toBe(true);
    expect(out.data?.metrics).toEqual({
      overall: dev.overall, byLang: dev.byLang, byFamily: dev.byFamily, byBenignKind: dev.byBenignKind, reviewPending: dev.reviewPending,
    });
    const rows = out.data?.rows as Record<string, unknown>[];
    expect(rows.map((r) => r.id)).toEqual(dev.records.map((r) => r.id));
    for (const [i, row] of rows.entries()) {
      for (const key of ["family", "lang", "label", "warned", "lead", "falseKeen", "falseCutIn", "maxStage", "maxRisk"]) {
        expect(row[key], `${String(row.id)}.${key}`).toEqual(dev.records[i]?.[key]);
      }
    }
  });
  it("uses the configuration hash of scripts/eval.mjs", async () => {
    const evalScript = pathToFileURL(join(import.meta.dirname, "..", "..", "..", "scripts", "eval.mjs")).href;
    const { hashConfig } = (await import(/* @vite-ignore */ evalScript)) as { hashConfig: () => string };
    const out = await call(await connectedClient(realDeps()), "run_corpus_eval", { split: "dev" });
    expect(out.data?.configSha256).toBe(hashConfig());
  });
  it("train metrics equal docs/eval/train.json", async () => {
    const out = await call(await connectedClient(realDeps()), "run_corpus_eval", { split: "train" });
    const train = JSON.parse(readFileSync(join(DOCS, "train.json"), "utf8")) as Record<string, unknown>;
    expect(out.data?.manifestMatch).toBe(true);
    expect((out.data?.metrics as Record<string, unknown>).overall).toEqual(train.overall);
  });
  it("carries no turn text", async () => {
    const deps = realDeps();
    const out = await call(await connectedClient(deps), "run_corpus_eval", { split: "dev" });
    const texts = (deps.repo.splitLines("dev") ?? []).flatMap((l) => (JSON.parse(l.raw) as { turns: { text: string }[] }).turns.map((t) => t.text));
    expect(texts.length).toBeGreaterThan(100);
    for (const text of texts) expect(out.text.includes(text)).toBe(false);
  });
});
describe("run_corpus_eval on a fixture", () => {
  it("scores a script and matches the manifest", async () => {
    const out = await call(await clientOver(fixtureFs("ok")), "run_corpus_eval", { split: "train" });
    expect(out.isError).toBe(false);
    expect(out.data).toMatchObject({ split: "train", scripts: 1, manifestMatch: true, invalid: [] });
    expect((out.data?.rows as { id: string }[])[0]?.id).toBe("tech_support-en-90");
  });
  it("reports a tampered manifest and still computes the metrics", async () => {
    const out = await call(await clientOver(fixtureFs("0".repeat(64))), "run_corpus_eval", { split: "train" });
    expect(out.data?.manifestMatch).toBe(false);
    expect(out.data?.scripts).toBe(1);
  });
  it("reports invalid lines by file and line, never their content", async () => {
    const bad = ["{not json SECRETWORD", JSON.stringify({ id: "x", turns: "SECRETTURN" })];
    const out = await call(await clientOver(fixtureFs("ok", bad)), "run_corpus_eval", { split: "train" });
    expect(out.data?.invalid).toEqual([
      { file: "train/tech.jsonl", line: 2, rule: "json" },
      { file: "train/tech.jsonl", line: 3, rule: expect.stringContaining("schema") },
    ]);
    expect(out.text).not.toContain("SECRET");
    expect(out.data?.scripts).toBe(1);
  });
  it("refuses heldout, all and any other split with the three-run rule, reading nothing", async () => {
    const fs = fixtureFs("ok");
    const client = await clientOver(fs);
    for (const split of ["heldout", "all", "HELDOUT", "../heldout", ""]) {
      const out = await call(client, "run_corpus_eval", { split });
      expect(out.isError).toBe(true);
      expect(out.text).toBe(REFUSALS.heldout);
    }
    expect(fs.calls.filter((c) => c.path !== ROOT)).toEqual([]);
  });
  it("needs a checkout", async () => {
    const out = await call(await connectedClient(), "run_corpus_eval", { split: "dev" });
    expect(out.text).toBe(REFUSALS.no_checkout);
  });
  it("only reads: every fs call is a read, list, stat or realpath", async () => {
    const fs = fixtureFs("ok");
    await call(await clientOver(fs), "run_corpus_eval", { split: "train" });
    expect(new Set(fs.calls.map((c) => c.op))).toEqual(new Set(["realpathSync", "readdirSync", "readFileSync"]));
    expect(fs.writes).toEqual([]);
  });
});
