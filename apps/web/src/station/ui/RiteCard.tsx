import type { Stage } from "@keen/engine";
import { useI18n } from "../../i18n/I18nProvider.tsx";
/** The cue chip with a small tail: a speech bubble that says "this is for you to say". */
function Cue({ text }: Readonly<{ text: string }>) {
  return (
    <div className="relative self-start pb-3">
      <p data-testid="rite-cue" className="rounded-xl border-[3px] border-ink bg-signal px-3 py-1 text-[22px] font-bold text-ink">
        {text}
      </p>
      <svg aria-hidden="true" focusable="false" viewBox="0 0 24 14" width="24" height="14" className="absolute bottom-0 left-6" fill="var(--color-signal)" stroke="var(--color-ink)" strokeWidth="3" strokeLinejoin="round">
        <path d="M2 0 L12 12 L22 0" />
      </svg>
    </div>
  );
}
/** One calm line the user can say aloud, for stages 1 to 4 (stage 5 is the keen card). The visual centre of the screen. */
export function RiteCard({ stage }: Readonly<{ stage: Stage }>) {
  const { t } = useI18n();
  if (stage < 1 || stage > 4) return null;
  return (
    <section aria-label={t("station.rite.title")} className="plate flex flex-col gap-2" style={{ borderColor: `var(--color-stage-${stage})`, padding: "1rem" }}>
      <Cue text={t("station.rite.title")} />
      <p data-testid="rite-line" className="rite-line font-heading font-bold">{t(`rite.${stage}`)}</p>
    </section>
  );
}
