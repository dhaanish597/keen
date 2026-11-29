// A small seeded property harness. fast-check is not a dependency of @keen/worker and this lane
// may add only one dependency, so the switchboard properties use this instead. Failures print
// the seed, the run number and the shrunk counterexample, as the pbt-honesty steering asks.
export type Rng = Readonly<{
  next: () => number;
  int: (lo: number, hi: number) => number;
  bool: (p?: number) => boolean;
  pick: <T>(items: readonly T[]) => T;
}>;
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number): number => lo + Math.floor(next() * (hi - lo + 1));
  return {
    next,
    int,
    bool: (p = 0.5) => next() < p,
    pick: <T>(items: readonly T[]): T => items[int(0, items.length - 1)] as T,
  };
}
export function arrayOf<T>(rng: Rng, min: number, max: number, make: (rng: Rng) => T): T[] {
  return Array.from({ length: rng.int(min, max) }, () => make(rng));
}
/** Shrink candidates for a list: halves first, then each single removal. */
export function shrinkArray<T>(items: readonly T[]): T[][] {
  if (items.length === 0) return [];
  const half = Math.ceil(items.length / 2);
  const out: T[][] = [items.slice(0, half), items.slice(half)];
  for (let i = 0; i < items.length; i += 1) out.push([...items.slice(0, i), ...items.slice(i + 1)]);
  return out.filter((c) => c.length < items.length);
}
type Options<T> = Readonly<{ runs?: number; seed?: number; shrink?: (value: T) => readonly T[] }>;
async function fails<T>(prop: (value: T) => unknown, value: T): Promise<Error | null> {
  try {
    await prop(value);
    return null;
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
}
async function shrinkValue<T>(prop: (value: T) => unknown, start: T, error: Error, shrink: (v: T) => readonly T[]) {
  let best = start;
  let bestError = error;
  for (let progress = true; progress; ) {
    progress = false;
    for (const candidate of shrink(best)) {
      const err = await fails(prop, candidate);
      if (err !== null) {
        best = candidate;
        bestError = err;
        progress = true;
        break;
      }
    }
  }
  return { best, bestError };
}
export async function forAll<T>(
  name: string,
  gen: (rng: Rng) => T,
  prop: (value: T) => unknown,
  options: Options<T> = {},
): Promise<void> {
  const runs = options.runs ?? 200;
  const seed = options.seed ?? 20261129;
  for (let run = 0; run < runs; run += 1) {
    const value = gen(makeRng(seed + run));
    const error = await fails(prop, value);
    if (error === null) continue;
    const { best, bestError } = await shrinkValue(prop, value, error, options.shrink ?? (() => []));
    throw new Error(
      `Property "${name}" failed (seed ${seed + run}, run ${run}).\nShrunk counterexample: ${JSON.stringify(best)}\n${bestError.message}`,
    );
  }
}
