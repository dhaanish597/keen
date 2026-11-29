// Pure aggregation for GET /api/lab (requirement 9.1). Percentiles use the nearest-rank method.
import { OUTCOMES } from "../ai/engine-ai.ts";
import type { LabResponse, Outcome, ProviderStats } from "../ai/engine-ai.ts";
import type { TelemetryRow } from "./rows.ts";
export const LAB_WINDOW_MS = 24 * 3_600_000;
type ProviderName = TelemetryRow["provider"];
const PROVIDERS: readonly ProviderName[] = ["groq", "workers_ai", "lexicon"];
function nearestRank(sorted: readonly number[], fraction: number): number | null {
  if (sorted.length === 0) return null;
  return sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)] ?? null;
}
function statsFor(rows: readonly TelemetryRow[]): ProviderStats {
  const outcomes = Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<Outcome, number>;
  for (const r of rows) outcomes[r.outcome] += 1;
  const latencies = rows.map((r) => r.latencyMs).sort((a, b) => a - b);
  return {
    calls: rows.length,
    ok: rows.filter((r) => r.ok).length,
    retries: rows.filter((r) => r.retry).length,
    outcomes,
    p50Ms: nearestRank(latencies, 0.5),
    p95Ms: nearestRank(latencies, 0.95),
  };
}
// One analyze response is an answered model row or a lexicon row (every request that no model
// answered writes exactly one lexicon row).
const isResponse = (r: TelemetryRow): boolean => r.provider === "lexicon" || r.ok;
export function summarise(rows: readonly TelemetryRow[], now: number): LabResponse {
  const recent = rows.filter((r) => r.ts >= now - LAB_WINDOW_MS);
  const providers = Object.fromEntries(
    PROVIDERS.map((p) => [p, statsFor(recent.filter((r) => r.provider === p))]),
  ) as Record<ProviderName, ProviderStats>;
  return {
    ok: true,
    windowHours: 24,
    providers,
    degradedResponses: recent.filter((r) => r.provider === "lexicon").length,
    totalResponses: recent.filter(isResponse).length,
  };
}
