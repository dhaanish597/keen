// R12.5, R12.6: the claims writer. Performance claims come only from the heldout aggregate;
// corpus counts come from the split manifest; hand-entered cited claims never change.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { buildClaims, formatDisplay, roundHalfUp } from "../lib/claims-build.mjs";
import { runClaims } from "../claims.mjs";

const MANIFEST = {
  seed: 20261129,
  ratios: { train: 0.6, dev: 0.2, heldout: 0.2 },
  source: { count: 120, sha256: "aa" },
  splits: {
    train: { count: 58, sha256: "bb" },
    dev: { count: 31, sha256: "cc" },
    heldout: { count: 31, sha256: "dd" },
  },
};

function group(overrides = {}) {
  return {
    scam: { n: 24, warned: 20, recall: 20 / 24 },
    benign: { n: 7, falseKeen: 1, falseKeenRate: 1 / 7, falseCutIn: 1, falseCutInRate: 1 / 7 },
    lead: { n: 20, median: 4.5 },
    ...overrides,
  };
}

function heldout(overrides = {}) {
  return {
    split: "heldout",
    scripts: 31,
    runs: 1,
    overall: group(),
    byLang: {
      en: group({ scam: { n: 8, warned: 6, recall: 0.75 } }),
      hi: group({ scam: { n: 8, warned: 8, recall: 1 } }),
      ta: group({ scam: { n: 0, warned: 0, recall: null }, lead: { n: 0, median: null } }),
    },
    ...overrides,
  };
}

const MANUAL = {
  id: "ncrp.reports_2024",
  value: 1234567,
  display: "12.3 lakh",
  n: 1234567,
  source: { url: "https://example.org/report", title: "A cited report", accessed: "2026-11-29" },
  generated: false,
};

const byId = (claims, id) => claims.claims.find((c) => c.id === id);

describe("roundHalfUp and formatDisplay", () => {
  test.each([
    [0.8333, "83%"],
    [0.835, "84%"],
    [0.8349, "83%"],
    [0, "0%"],
    [1, "100%"],
    [1 / 7, "14%"],
  ])("ratio %s displays as %s", (value, display) => {
    expect(formatDisplay("ratio", value)).toBe(display);
  });

  test.each([
    [1.25, "1.3"],
    [4, "4.0"],
    [4.5, "4.5"],
    [0.04, "0.0"],
    [0.05, "0.1"],
  ])("lead %s displays as %s", (value, display) => {
    expect(formatDisplay("turns", value)).toBe(display);
  });

  test("counts display as whole numbers", () => {
    expect(formatDisplay("count", 31)).toBe("31");
  });

  test("rounds half up, not to even, and does not drift on binary fractions", () => {
    expect(roundHalfUp(0.125, 2)).toBe(0.13);
    expect(roundHalfUp(2.5, 0)).toBe(3);
    expect(roundHalfUp(83.5, 0)).toBe(84);
    expect(roundHalfUp(1.005, 2)).toBe(1.01);
  });
});

describe("buildClaims", () => {
  test("without a heldout file there are no performance claims, only corpus counts", () => {
    const result = buildClaims({ heldout: null, manifest: MANIFEST, existing: [] });
    const ids = result.claims.map((c) => c.id);
    expect(ids.filter((id) => id.startsWith("heldout."))).toEqual([]);
    expect(ids).toEqual(expect.arrayContaining(["corpus.total", "corpus.train", "corpus.dev", "corpus.heldout"]));
    expect(byId(result, "corpus.total")).toEqual({
      id: "corpus.total",
      value: 120,
      display: "120",
      n: 120,
      source: { file: "packages/corpus/data/split-manifest.json", field: "source.count" },
      generated: true,
    });
  });

  test("with no manifest either, the result holds only manual claims", () => {
    const result = buildClaims({ heldout: null, manifest: null, existing: [MANUAL] });
    expect(result.claims).toEqual([MANUAL]);
  });

  test("heldout metrics become claims with raw value, display, n and source", () => {
    const result = buildClaims({ heldout: heldout(), manifest: MANIFEST, existing: [] });
    expect(byId(result, "heldout.scam_recall")).toEqual({
      id: "heldout.scam_recall",
      value: 20 / 24,
      display: "83%",
      n: 24,
      source: { file: "docs/eval/heldout.json", field: "overall.scam.recall" },
      generated: true,
    });
    expect(byId(result, "heldout.false_keen_rate")).toMatchObject({ value: 1 / 7, display: "14%", n: 7 });
    expect(byId(result, "heldout.median_lead_turns")).toMatchObject({ value: 4.5, display: "4.5", n: 20 });
    expect(byId(result, "heldout.scam_recall.en")).toMatchObject({ display: "75%", n: 8 });
    expect(byId(result, "heldout.scam_recall.hi")).toMatchObject({ display: "100%", n: 8 });
  });

  test("a metric with denominator 0 (null) produces no claim", () => {
    const result = buildClaims({ heldout: heldout(), manifest: MANIFEST, existing: [] });
    expect(byId(result, "heldout.scam_recall.ta")).toBeUndefined();
    const empty = heldout({ overall: group({ scam: { n: 0, warned: 0, recall: null } }) });
    expect(byId(buildClaims({ heldout: empty, manifest: MANIFEST, existing: [] }), "heldout.scam_recall")).toBeUndefined();
  });

  test("manual cited claims are kept byte-identical, with or without heldout", () => {
    const withHeldout = buildClaims({ heldout: heldout(), manifest: MANIFEST, existing: [MANUAL] });
    const without = buildClaims({ heldout: null, manifest: MANIFEST, existing: [MANUAL] });
    for (const result of [withHeldout, without]) {
      const kept = result.claims.find((c) => c.id === MANUAL.id);
      expect(JSON.stringify(kept)).toBe(JSON.stringify(MANUAL));
    }
  });

  test("generated claims from an earlier run are dropped when their source is gone", () => {
    const first = buildClaims({ heldout: heldout(), manifest: MANIFEST, existing: [MANUAL] });
    const second = buildClaims({ heldout: null, manifest: MANIFEST, existing: first.claims });
    expect(byId(second, "heldout.scam_recall")).toBeUndefined();
    expect(byId(second, MANUAL.id)).toEqual(MANUAL);
  });

  test("is idempotent: building from its own output gives the same output", () => {
    const first = buildClaims({ heldout: heldout(), manifest: MANIFEST, existing: [MANUAL] });
    const second = buildClaims({ heldout: heldout(), manifest: MANIFEST, existing: first.claims });
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  test("a manual claim that reuses a generated id is an error that names the id, not a value", () => {
    const clash = { ...MANUAL, id: "corpus.total" };
    expect(() => buildClaims({ heldout: null, manifest: MANIFEST, existing: [clash] })).toThrow(/corpus\.total/);
  });

  test("a malformed manual claim is an error", () => {
    expect(() => buildClaims({ heldout: null, manifest: MANIFEST, existing: [{ id: "x", generated: false }] })).toThrow(/claim 0/);
  });

  test("refuses a heldout file that is not a heldout aggregate or that holds per-script records", () => {
    expect(() => buildClaims({ heldout: { ...heldout(), split: "dev" }, manifest: null, existing: [] })).toThrow(/heldout/);
    expect(() => buildClaims({ heldout: { ...heldout(), records: [] }, manifest: null, existing: [] })).toThrow(/records/);
  });
});

describe("runClaims", () => {
  function setup({ withHeldout }) {
    const dir = mkdtempSync(join(tmpdir(), "keen-claims-"));
    const paths = {
      heldoutPath: join(dir, "heldout.json"),
      manifestPath: join(dir, "split-manifest.json"),
      outPath: join(dir, "claims.json"),
      repoFacts: null,
      gitFacts: null,
    };
    writeFileSync(paths.manifestPath, JSON.stringify(MANIFEST));
    if (withHeldout) writeFileSync(paths.heldoutPath, JSON.stringify(heldout()));
    writeFileSync(paths.outPath, `${JSON.stringify({ claims: [MANUAL] }, null, 2)}\n`);
    return paths;
  }

  test("writes docs/claims.json with generated claims and the manual one", () => {
    const paths = setup({ withHeldout: true });
    expect(runClaims(paths).code).toBe(0);
    const out = JSON.parse(readFileSync(paths.outPath, "utf8"));
    expect(out.claims.map((c) => c.id)).toContain("heldout.scam_recall");
    expect(out.claims.at(-1)).toEqual(MANUAL);
  });

  test("a missing heldout file is not an error and yields no performance claims", () => {
    const paths = setup({ withHeldout: false });
    expect(runClaims(paths).code).toBe(0);
    const out = JSON.parse(readFileSync(paths.outPath, "utf8"));
    expect(out.claims.some((c) => c.id.startsWith("heldout.scam"))).toBe(false);
    expect(out.claims.some((c) => c.id === "corpus.total")).toBe(true);
  });

  test("the output is byte-identical on a second run", () => {
    const paths = setup({ withHeldout: true });
    runClaims(paths);
    const first = readFileSync(paths.outPath, "utf8");
    runClaims(paths);
    expect(readFileSync(paths.outPath, "utf8")).toBe(first);
  });

  test("unreadable existing claims stop the run with exit 1 and leave the file alone", () => {
    const paths = setup({ withHeldout: true });
    writeFileSync(paths.outPath, "{ broken");
    expect(runClaims(paths).code).toBe(1);
    expect(readFileSync(paths.outPath, "utf8")).toBe("{ broken");
  });
  test("injected repository and git facts become claims, and the corpus claims stay first", () => {
    const paths = setup({ withHeldout: false });
    const repoFacts = {
      specs: { total: 2, feature: 1, requirementsFirst: 1, designFirst: 0, bugfix: 1 },
      requirements: { total: 3, acceptanceCriteria: 5 },
      properties: { total: 4 },
      hooks: { files: 1, entries: 1, byTrigger: { SessionStart: 1 } },
      steering: { total: 1, byInclusion: { always: 1 } },
      agents: { total: 1, byModel: { m: 1 } },
      mcp: { tools: 2 },
      corpus: { families: 8 },
    };
    const gitFacts = { commit: "abc1234", total: 9, byTag: { one: 9 }, untagged: 0 };
    expect(runClaims({ ...paths, repoFacts, gitFacts }).code).toBe(0);
    const out = JSON.parse(readFileSync(paths.outPath, "utf8"));
    expect(out.claims.slice(0, 4).map((c) => c.id)).toEqual(["corpus.total", "corpus.train", "corpus.dev", "corpus.heldout"]);
    expect(out.claims.find((c) => c.id === "kiro.specs.total").value).toBe(2);
    expect(out.claims.find((c) => c.id === "git.commit").value).toBe("abc1234");
    expect(out.claims.at(-1)).toEqual(MANUAL);
    const first = readFileSync(paths.outPath, "utf8");
    runClaims({ ...paths, repoFacts, gitFacts });
    expect(readFileSync(paths.outPath, "utf8")).toBe(first);
  });
  test("with no options for facts, the facts are collected from the root and a bad root stops the run", () => {
    const paths = setup({ withHeldout: false });
    const { repoFacts, gitFacts, ...rest } = paths;
    const before = readFileSync(paths.outPath, "utf8");
    const result = runClaims({ ...rest, root: mkdtempSync(join(tmpdir(), "keen-empty-")) });
    expect(result.code).toBe(1);
    expect(result.message).toMatch(/\.kiro\/specs/);
    expect(readFileSync(paths.outPath, "utf8")).toBe(before);
  });
});
