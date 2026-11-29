// The fallback order drawn as three plates joined by cords: Groq, then Workers AI, then the word list on the
// device. Each plate holds that helper's share of the calls and its two latency bars, with the figures
// printed beside the bars. The cords are decorative; the order is the list order and the step numbers.
import { Plate, type Tone } from "../art/index.ts";
import { LadderArrow } from "../art/yard-lab.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { LabBar } from "./LabBar.tsx";
import type { ProviderBars } from "./lab-bars.ts";
import { LAB_PROVIDERS, type LabProvider } from "./lab-view.ts";

const TONES: Readonly<Record<LabProvider, Tone>> = { groq: "exchange", workers_ai: "teal", lexicon: "amber" };

function Figure({ label, text, pct, tone }: Readonly<{ label: string; text: string; pct: number | null; tone: Tone }>) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        <span>{label}</span>
        <span className="font-mono text-[0.9em] font-bold">{text}</span>
      </div>
      <LabBar pct={pct} tone={tone} />
    </div>
  );
}

function ProviderPlate({ index, provider, bars }: Readonly<{ index: number; provider: LabProvider; bars: ProviderBars | null }>) {
  const { t } = useI18n();
  const tone = TONES[provider];
  return (
    <Plate className="flex h-full flex-col gap-3 px-4! py-4" data-provider={provider}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-[3px] border-ink font-mono text-2xl font-bold text-plate" style={{ background: `var(--color-${tone})` }}>
          {index + 1}
        </span>
        <div className="flex min-w-0 flex-col">
          <h2 className="font-heading text-2xl font-bold leading-tight">{t(`lab.provider.${provider}`)}</h2>
          {bars === null ? null : <span className="font-mono text-[0.9em] font-bold">{t("lab.value.calls", { count: bars.callsText })}</span>}
        </div>
      </div>
      {bars === null ? null : (
        <>
          <Figure label={t("lab.bar.share")} text={bars.shareText} pct={bars.sharePct} tone={tone} />
          <Figure label={t("lab.bar.p50")} text={bars.p50Text === "–" ? "–" : t("lab.value.ms", { value: bars.p50Text })} pct={bars.p50Pct} tone={tone} />
          <Figure label={t("lab.bar.p95")} text={bars.p95Text === "–" ? "–" : t("lab.value.ms", { value: bars.p95Text })} pct={bars.p95Pct} tone={tone} />
        </>
      )}
    </Plate>
  );
}

/** `bars` is null while there is nothing to measure: the plates and cords still show the order. */
export function LabLadder({ bars }: Readonly<{ bars: readonly ProviderBars[] | null }>) {
  const { t } = useI18n();
  return (
    <ol aria-label={t("lab.ladder.label")} className="grid grid-cols-1 gap-12 md:grid-cols-3 md:gap-14">
      {LAB_PROVIDERS.map((provider, index) => (
        <li key={provider} className="relative">
          <ProviderPlate index={index} provider={provider} bars={bars?.[index] ?? null} />
          {index < LAB_PROVIDERS.length - 1 ? (
            <span aria-hidden="true" className="pointer-events-none absolute -bottom-[3.25rem] left-1/2 -ml-6 rotate-90 md:-right-[3.75rem] md:bottom-auto md:left-auto md:top-1/2 md:-mt-6 md:ml-0 md:rotate-0">
              <LadderArrow tone={TONES[provider]} />
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
