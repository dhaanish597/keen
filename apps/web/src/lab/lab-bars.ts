// The /lab numbers as bar lengths (Enamel Exchange, lane Y). Pure: every length is a finite percentage in
// [0, 100] whatever the counts, and the text that goes beside each bar comes from `labView`, so a bar never
// stands alone (the figure is always printed next to it).
import type { Lang, LabResponse } from "@keen/engine";
import { DASH, LAB_PROVIDERS, type LabProvider, type LabViewModel } from "./lab-view.ts";

export type ProviderBars = Readonly<{
  provider: LabProvider;
  /** Share of all calls, 0..100, for the bar. */
  sharePct: number;
  shareText: string;
  callsText: string;
  /** Latency bars, 0..100 on one scale shared by all providers; null when nothing was measured. */
  p50Pct: number | null;
  p95Pct: number | null;
  p50Text: string;
  p95Text: string;
}>;

const clampPct = (x: number): number => (Number.isFinite(x) ? Math.min(100, Math.max(0, x)) : 0);
/** A bar for a figure above zero is at least this wide, so it can be seen; the printed number is exact. */
const MIN_VISIBLE = 2;
const visible = (pct: number): number => (pct > 0 ? Math.max(MIN_VISIBLE, clampPct(pct)) : 0);

function latencyPct(ms: number | null, scale: number): number | null {
  if (ms === null || !Number.isFinite(ms) || ms < 0 || scale <= 0) return null;
  return visible((ms / scale) * 100);
}

export function labBars(lab: LabResponse, view: LabViewModel, lang: Lang): readonly ProviderBars[] {
  const percent = new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 0 });
  const totalCalls = LAB_PROVIDERS.reduce((sum, p) => sum + lab.providers[p].calls, 0);
  const latencies = LAB_PROVIDERS.flatMap((p) => [lab.providers[p].p50Ms, lab.providers[p].p95Ms]);
  const scale = Math.max(0, ...latencies.filter((ms): ms is number => ms !== null && Number.isFinite(ms)));
  return LAB_PROVIDERS.map((provider, i) => {
    const stats = lab.providers[provider];
    const row = view.rows[i];
    const share = totalCalls > 0 ? stats.calls / totalCalls : 0;
    return {
      provider,
      sharePct: visible(clampPct(share * 100)),
      shareText: totalCalls > 0 ? percent.format(clampPct(share * 100) / 100) : DASH,
      callsText: row?.calls ?? DASH,
      p50Pct: latencyPct(stats.p50Ms, scale),
      p95Pct: latencyPct(stats.p95Ms, scale),
      p50Text: row?.p50 ?? DASH,
      p95Text: row?.p95 ?? DASH,
    };
  });
}
