// Claims builder (Requirements 12.5, 12.6). Pure: takes parsed inputs, returns the claims
// object. Performance claims come only from the heldout aggregate; corpus counts come from
// the split manifest; hand-entered cited claims pass through unchanged.
import { z } from "zod";
import { gitClaims, repoClaims } from "./claims-facts.mjs";

export const HELDOUT_FILE = "docs/eval/heldout.json";
export const MANIFEST_FILE = "packages/corpus/data/split-manifest.json";
const PERCENT = 100;
const RATIO_DIGITS = 0;
const LEAD_DIGITS = 1;
const SCALE_PRECISION = 6;

/** Rounds half up (away from zero for positives) and survives binary fractions like 1.005. */
export function roundHalfUp(value, digits) {
  const scale = 10 ** digits;
  const scaled = Number((value * scale).toFixed(SCALE_PRECISION));
  return Math.floor(scaled + 0.5) / scale;
}

/** One fixed rounding rule per kind: ratios to whole percent, leads to one decimal. */
export function formatDisplay(kind, value) {
  if (kind === "ratio") return `${roundHalfUp(value * PERCENT, RATIO_DIGITS).toFixed(RATIO_DIGITS)}%`;
  if (kind === "turns") return roundHalfUp(value, LEAD_DIGITS).toFixed(LEAD_DIGITS);
  return String(value);
}

const SourceSchema = z.union([
  z.object({ file: z.string().min(1), field: z.string().min(1) }).strict(),
  z.object({ url: z.string().min(1), title: z.string().min(1), accessed: z.string().min(1) }).strict(),
]);

const ClaimSchema = z
  .object({
    id: z.string().min(1),
    value: z.union([z.number(), z.string()]),
    display: z.string().min(1),
    n: z.number().nullable(),
    source: SourceSchema,
    generated: z.boolean(),
  })
  .strict();

function claim(id, kind, value, n, file, field) {
  return { id, value, display: formatDisplay(kind, value), n, source: { file, field }, generated: true };
}

function manifestClaims(manifest) {
  if (manifest === null) return [];
  const rows = [
    ["corpus.total", manifest.source.count, "source.count"],
    ...["train", "dev", "heldout"].map((s) => [`corpus.${s}`, manifest.splits[s].count, `splits.${s}.count`]),
  ];
  return rows.map(([id, count, field]) => claim(id, "count", count, count, MANIFEST_FILE, field));
}

function ratioClaim(id, metric, path) {
  return metric.value === null ? [] : [claim(id, "ratio", metric.value, metric.n, HELDOUT_FILE, path)];
}

function overallClaims(heldout) {
  const { scam, benign, lead } = heldout.overall;
  const rows = [
    ...ratioClaim("heldout.scam_recall", { value: scam.recall, n: scam.n }, "overall.scam.recall"),
    ...ratioClaim("heldout.false_keen_rate", { value: benign.falseKeenRate, n: benign.n }, "overall.benign.falseKeenRate"),
  ];
  if (lead.median !== null) {
    rows.push(claim("heldout.median_lead_turns", "turns", lead.median, lead.n, HELDOUT_FILE, "overall.lead.median"));
  }
  return rows;
}

function languageClaims(heldout) {
  return Object.entries(heldout.byLang ?? {}).flatMap(([lang, group]) =>
    ratioClaim(`heldout.scam_recall.${lang}`, { value: group.scam.recall, n: group.scam.n }, `byLang.${lang}.scam.recall`),
  );
}

function checkHeldout(heldout) {
  if (heldout.split !== "heldout") throw new Error("claims: the heldout file is not a heldout aggregate");
  if ("records" in heldout) throw new Error("claims: the heldout file holds per-script records");
}

function heldoutClaims(heldout) {
  if (heldout === null) return [];
  checkHeldout(heldout);
  return [
    claim("heldout.scripts", "count", heldout.scripts, heldout.scripts, HELDOUT_FILE, "scripts"),
    ...overallClaims(heldout),
    ...languageClaims(heldout),
  ];
}

function manualClaims(existing, generatedIds) {
  const manual = existing.filter((c) => c?.generated !== true);
  manual.forEach((c, index) => {
    if (!ClaimSchema.safeParse(c).success) throw new Error(`claims: manual claim ${index} is malformed`);
    if (generatedIds.has(c.id)) throw new Error(`claims: manual claim uses the generated id ${c.id}`);
  });
  return manual;
}

/**
 * Builds { claims } from the held-out aggregate (or null), the split manifest (or null), the
 * repository facts and git facts (each optional or null) and the claims already on file.
 * Generated claims are rebuilt; the rest are kept as they are.
 */
export function buildClaims({ heldout, manifest, existing, repoFacts = null, gitFacts = null }) {
  const generated = [
    ...manifestClaims(manifest),
    ...heldoutClaims(heldout),
    ...(repoFacts === null ? [] : repoClaims(repoFacts)),
    ...(gitFacts === null ? [] : gitClaims(gitFacts)),
  ];
  const manual = manualClaims(existing, new Set(generated.map((c) => c.id)));
  return { claims: [...generated, ...manual] };
}
