// The /lab numbers as text (ops-hardening 11.1, 11.4, P60). Pure: counts become strings in the
// reader's number format, and anything missing or undefined by arithmetic becomes a dash.
import type { Lang, LabResponse, Outcome } from "@keen/engine";
export const DASH = "–";
export type LabProvider = "groq" | "workers_ai" | "lexicon";
export const LAB_PROVIDERS: readonly LabProvider[] = ["groq", "workers_ai", "lexicon"];
const OUTCOME_ORDER: readonly Outcome[] = ["ok", "timeout", "rate_limited", "schema_error", "http_error"];
export type LabOutcome = Readonly<{ key: Outcome; count: string }>;
export type LabRow = Readonly<{
  provider: LabProvider;
  calls: string;
  okShare: string;
  retries: string;
  /** Only the outcomes that happened, in a fixed order. Empty means none: show a dash. */
  outcomes: readonly LabOutcome[];
  p50: string;
  p95: string;
}>;
export type LabViewModel = Readonly<{
  rows: readonly LabRow[];
  total: string;
  degraded: string;
  degradedShare: string;
  /** No call in the window: show the calm "nothing yet" message instead of a table of zeros. */
  empty: boolean;
}>;
type Format = Readonly<{ count: (n: number) => string; share: (part: number, whole: number) => string }>;
function formatter(lang: Lang): Format {
  const numbers = new Intl.NumberFormat(lang);
  const percent = new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 });
  return {
    count: (n) => (Number.isFinite(n) ? numbers.format(n) : DASH),
    share: (part, whole) => {
      if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return DASH;
      return percent.format(Math.min(1, Math.max(0, part / whole)));
    },
  };
}
function rowOf(provider: LabProvider, stats: LabResponse["providers"][LabProvider], f: Format): LabRow {
  const latency = (ms: number | null): string => (ms === null ? DASH : f.count(ms));
  return {
    provider,
    calls: f.count(stats.calls),
    okShare: f.share(stats.ok, stats.calls),
    retries: f.count(stats.retries),
    outcomes: OUTCOME_ORDER.filter((key) => (stats.outcomes[key] ?? 0) > 0).map((key) => ({ key, count: f.count(stats.outcomes[key] ?? 0) })),
    p50: latency(stats.p50Ms),
    p95: latency(stats.p95Ms),
  };
}
export function labView(lab: LabResponse, lang: Lang): LabViewModel {
  const f = formatter(lang);
  const calls = LAB_PROVIDERS.reduce((sum, p) => sum + lab.providers[p].calls, 0);
  return {
    rows: LAB_PROVIDERS.map((p) => rowOf(p, lab.providers[p], f)),
    total: f.count(lab.totalResponses),
    degraded: f.count(lab.degradedResponses),
    degradedShare: f.share(lab.degradedResponses, lab.totalResponses),
    empty: calls === 0 && lab.totalResponses === 0,
  };
}
