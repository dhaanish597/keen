import { describe, expect, it } from "vitest";
import { createRepoReader, findRepoRoot } from "../src/repo-reader.ts";
import { createFakeFs } from "./helpers/fake-fs.ts";
const ROOT = "/repo";
const LEX = `${ROOT}/packages/engine/lexicon`;
const DATA = `${ROOT}/packages/corpus/data`;
const FILES: Record<string, string> = {
  [`${LEX}/ACCUSATION.json`]: "{acc}",
  [`${LEX}/weights.json`]: "{w}",
  [`${LEX}/notes.txt`]: "ignored",
  [`${DATA}/train/a.jsonl`]: "t1\nt2\n",
  [`${DATA}/train/b.jsonl`]: "t3",
  [`${DATA}/dev/a.jsonl`]: "d1\n",
  [`${DATA}/heldout/a.jsonl`]: "SECRET-HELDOUT",
  [`${DATA}/all/a.jsonl`]: "SECRET-ALL",
  [`${DATA}/split-manifest.json`]: "{manifest}",
  [`${ROOT}/pnpm-workspace.yaml`]: "packages: []",
};
describe("RepoReader allowlist", () => {
  it("reads each allowlisted location", () => {
    const reader = createRepoReader(ROOT, createFakeFs(FILES));
    expect(reader.lexiconFile("ACCUSATION")).toBe("{acc}");
    expect(reader.lexiconFiles()).toEqual([
      { name: "ACCUSATION.json", text: "{acc}" },
      { name: "weights.json", text: "{w}" },
    ]);
    expect(reader.splitLines("train")).toEqual([
      { file: "train/a.jsonl", line: 1, raw: "t1" },
      { file: "train/a.jsonl", line: 2, raw: "t2" },
      { file: "train/b.jsonl", line: 1, raw: "t3" },
    ]);
    expect(reader.splitLines("dev")?.length).toBe(1);
    expect(reader.manifest()).toBe("{manifest}");
  });
  it("returns null for a lexicon type that is missing", () => {
    expect(createRepoReader(ROOT, createFakeFs(FILES)).lexiconFile("LEGIT_MARKER")).toBeNull();
  });
  it.each(["heldout", "all", "../heldout", "%2e%2e/heldout", "Heldout", "HELDOUT", "Data/Heldout", "dev/../heldout", "", "train/", "ALL"])(
    "refuses split %j before any fs call",
    (split) => {
      const fs = createFakeFs(FILES);
      expect(createRepoReader(ROOT, fs).splitLines(split)).toBeNull();
      expect(fs.calls.filter((c) => c.op !== "realpathSync").map((c) => c.path)).not.toContain(`${DATA}/heldout`);
      expect(fs.calls.some((c) => /heldout|\/all/i.test(c.path))).toBe(false);
    },
  );
  it("refuses a lexicon type outside the enum", () => {
    const fs = createFakeFs(FILES);
    expect(createRepoReader(ROOT, fs).lexiconFile("../../../data/heldout/a")).toBeNull();
    expect(fs.calls.filter((c) => c.path !== ROOT)).toEqual([]);
  });
  it("refuses a train folder that is a symlink into heldout, without reading it", () => {
    const fs = createFakeFs(FILES, { [`${DATA}/train`]: `${DATA}/heldout` });
    expect(createRepoReader(ROOT, fs).splitLines("train")).toBeNull();
    expect(fs.calls.filter((c) => c.op === "readFileSync" || c.op === "readdirSync")).toEqual([]);
  });
  it("refuses a lexicon file that is a symlink to another place", () => {
    const fs = createFakeFs(FILES, { [`${LEX}/ACCUSATION.json`]: `${DATA}/heldout/a.jsonl` });
    expect(createRepoReader(ROOT, fs).lexiconFile("ACCUSATION")).toBeNull();
    expect(fs.calls.some((c) => c.op === "readFileSync")).toBe(false);
  });
  it("refuses the manifest when it is a symlink into all", () => {
    const fs = createFakeFs(FILES, { [`${DATA}/split-manifest.json`]: `${DATA}/all/a.jsonl` });
    expect(createRepoReader(ROOT, fs).manifest()).toBeNull();
  });
  it("answers null and empty without a checkout", () => {
    const fs = createFakeFs(FILES);
    const reader = createRepoReader(null, fs);
    expect(reader.lexiconFile("ACCUSATION")).toBeNull();
    expect(reader.lexiconFiles()).toBeNull();
    expect(reader.splitLines("train")).toBeNull();
    expect(reader.manifest()).toBeNull();
    expect(fs.calls).toEqual([]);
  });
});
describe("findRepoRoot", () => {
  const withLex = { ...FILES, [`${LEX}/x.json`]: "{}" };
  it("walks up to the directory with pnpm-workspace.yaml and the lexicon", () => {
    expect(findRepoRoot(`${ROOT}/packages/mcp/src`, createFakeFs(withLex))).toBe(ROOT);
  });
  it("returns null outside a checkout", () => {
    expect(findRepoRoot("/elsewhere/deep/dir", createFakeFs(withLex))).toBeNull();
  });
});
