// Splitter core (Requirement 10.3, 10.5). Pure: no file access, no clock, no global
// randomness. The generator is mulberry32 seeded with SEED.
import { hashLines } from "./corpus-io.mjs";

export const SEED = 20261129;
export const RATIOS = Object.freeze({ train: 0.6, dev: 0.2, heldout: 0.2 });
export const SPLIT_NAMES = ["train", "dev", "heldout"];

export function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** round(0.2n) to heldout, round(0.2n) to dev, the rest to train. */
export function allocate(n) {
  const heldout = Math.round(RATIOS.heldout * n);
  const dev = Math.round(RATIOS.dev * n);
  return { heldout, dev, train: n - heldout - dev };
}

export function stratumKey(entry) {
  return `${entry.family}|${entry.label}|${entry.lang}`;
}

function byId(a, b) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Fisher-Yates on a copy. */
function shuffled(items, random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function groupByStratum(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const key = stratumKey(entry);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return groups;
}

/**
 * Strata are visited in sorted key order and members start in id order, so the result
 * depends only on the set of scripts and the seed, not on the order they arrive in.
 * @param {readonly {id: string, family: string, lang: string, label: string, raw: string}[]} entries
 * @returns {{ train: object[], dev: object[], heldout: object[] }} each sorted by id
 */
export function splitScripts(entries, seed = SEED) {
  const random = mulberry32(seed);
  const result = { train: [], dev: [], heldout: [] };
  const groups = groupByStratum(entries);
  for (const key of [...groups.keys()].sort()) {
    const members = shuffled([...groups.get(key)].sort(byId), random);
    const { heldout, dev } = allocate(members.length);
    result.heldout.push(...members.slice(0, heldout));
    result.dev.push(...members.slice(heldout, heldout + dev));
    result.train.push(...members.slice(heldout + dev));
  }
  for (const name of SPLIT_NAMES) result[name].sort(byId);
  return result;
}

function describeSet(entries) {
  return { count: entries.length, sha256: hashLines(entries.map((e) => e.raw)) };
}

/** The manifest has no timestamp, so a re-run is byte-identical. */
export function buildManifest(entries, result, seed = SEED) {
  return {
    seed,
    ratios: { ...RATIOS },
    source: describeSet(entries),
    splits: {
      train: describeSet(result.train),
      dev: describeSet(result.dev),
      heldout: describeSet(result.heldout),
    },
  };
}

/** Lines `split family label lang count`, sorted, for the CLI report. */
export function summarize(result) {
  const lines = [];
  for (const name of SPLIT_NAMES) {
    const counts = new Map();
    for (const entry of result[name]) counts.set(stratumKey(entry), (counts.get(stratumKey(entry)) ?? 0) + 1);
    for (const key of [...counts.keys()].sort()) lines.push(`${name} ${key.split("|").join(" ")} ${counts.get(key)}`);
  }
  return lines;
}
