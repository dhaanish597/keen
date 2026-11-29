import type { Stage } from "@keen/engine";
import { JackLamp, StagePictogram, stageTone } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { stageSummary } from "./station-announce.ts";
const LAMPS = [1, 2, 3, 4, 5] as const;
function Cell({ lamp, stage }: Readonly<{ lamp: (typeof LAMPS)[number]; stage: Stage }>) {
  const lit = lamp <= stage;
  const current = lamp === stage;
  return (
    <li
      data-testid="meter-stage"
      data-lit={lit}
      data-current={current}
      className={`flex flex-col items-center gap-1 rounded-xl px-0.5 py-2 ${current ? "plate" : ""}`}
      style={current ? { padding: "0.5rem 0.125rem" } : undefined}
    >
      <span data-testid="lamp" data-lit={lit}>
        <JackLamp size={40} state={lit ? "lit" : "off"} tone={stageTone(lamp)} />
      </span>
      <span className={lit ? "" : "opacity-40"}><StagePictogram stage={lamp} size={40} /></span>
      <span className="text-[20px] font-bold leading-none">{lamp}</span>
    </li>
  );
}
/** Five lamps over their stage pictograms, with the plain label large. State is text first: the lamps repeat it. */
export function Meter({ stage }: Readonly<{ stage: Stage }>) {
  const { t } = useI18n();
  const summary = stageSummary(t, stage);
  return (
    <section aria-label={t("station.meter.title")} className="flex flex-col gap-3">
      <ol aria-hidden="true" className="grid grid-cols-5 gap-1">
        {LAMPS.map((lamp) => <Cell key={lamp} lamp={lamp} stage={stage} />)}
      </ol>
      <p data-testid="meter-live" className="station-large font-bold" style={stage > 0 ? { color: `var(--color-stage-${stage})` } : undefined}>
        {summary}
      </p>
    </section>
  );
}
