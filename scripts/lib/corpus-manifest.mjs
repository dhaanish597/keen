// Manifest checks (Requirement 10.5): the splits must partition data/all, keep every
// line byte-identical to it, and the heldout hash must match the manifest.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { MANIFEST_NAME, SPLITS, hashLines, readSplit } from "./corpus-io.mjs";

const SetSchema = z.object({ count: z.int().min(0), sha256: z.string().regex(/^[0-9a-f]{64}$/) }).strict();
export const ManifestSchema = z
  .object({
    seed: z.int(),
    ratios: z.object({ train: z.number(), dev: z.number(), heldout: z.number() }).strict(),
    source: SetSchema,
    splits: z.object({ train: SetSchema, dev: SetSchema, heldout: SetSchema }).strict(),
  })
  .strict();

function idOf(entry) {
  return typeof entry.value?.id === "string" ? entry.value.id : undefined;
}

function readManifest(dataDir) {
  const path = join(dataDir, MANIFEST_NAME);
  if (!existsSync(path)) return undefined;
  try {
    return ManifestSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    return { success: false };
  }
}

function comparePartition(dataDir) {
  const failures = [];
  const all = new Map(readSplit(dataDir, "all").filter((e) => idOf(e)).map((e) => [idOf(e), e]));
  const placed = new Map();
  for (const split of SPLITS) {
    for (const entry of readSplit(dataDir, split).filter((e) => idOf(e))) {
      const { file, line } = entry;
      const source = all.get(idOf(entry));
      if (source === undefined) failures.push({ file, line, rule: "split-extra-script" });
      else if (source.raw !== entry.raw) failures.push({ file, line, rule: "split-line-mismatch" });
      if (placed.has(idOf(entry))) failures.push({ file, line, rule: "split-overlap" });
      placed.set(idOf(entry), true);
    }
  }
  for (const [id, { file, line }] of all) {
    if (!placed.has(id)) failures.push({ file, line, rule: "split-missing-script" });
  }
  return failures;
}

function heldoutHashFailures(dataDir, manifest) {
  const raws = readSplit(dataDir, "heldout").map((e) => e.raw);
  const { count, sha256 } = manifest.splits.heldout;
  return raws.length === count && hashLines(raws) === sha256 ? [] : [{ file: "heldout", rule: "heldout-hash" }];
}

/** Failures for the split state of a data folder. A folder that was never split passes. */
export function validateSplits(dataDir) {
  const manifest = readManifest(dataDir);
  const hasSplitFiles = SPLITS.some((split) => readSplit(dataDir, split).length > 0);
  if (manifest === undefined) {
    return hasSplitFiles ? [{ file: MANIFEST_NAME, rule: "manifest-missing" }] : [];
  }
  if (!manifest.success) return [{ file: MANIFEST_NAME, rule: "manifest-invalid" }];
  return [...comparePartition(dataDir), ...heldoutHashFailures(dataDir, manifest.data)];
}
