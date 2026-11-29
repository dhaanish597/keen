// One tombstone as an Edmondson card ticket (replay-graveyard 10.2, Enamel Exchange): the family's
// pictogram and name, the furthest stage as its badge and plain label, the order the stages appeared as a
// strip of badges, the day in mono, and a BURIED stamp. The five-lamp list and the explanation lines sit
// behind "More" so the card stays short. It is built from keys alone, so each viewer reads it in their own
// language. The same card is the preview a user sees before burying a script (without the stamp).
import type { TombstoneSubmit } from "@keen/engine";
import { useId } from "react";
import { Stamp, StagePictogram, TollTicket, stageTone } from "../../art/index.ts";
import { FamilyRoundel } from "../../art/yard-family.tsx";
import { TrailStrip } from "../../art/yard-trail.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { explanationKey, familyKey, stageLabelKey } from "../keys.ts";

export type TombstoneView = Pick<TombstoneSubmit, "family" | "maxStage" | "trail" | "explanation" | "day" | "source">;
export type TombstoneProps = Readonly<{ tombstone: TombstoneView; /** The BURIED stamp. Off for the preview of a card that is not buried yet. */ stamp?: boolean }>;

const STAGES = [1, 2, 3, 4, 5] as const;

function Lamp({ stage, order }: Readonly<{ stage: number; order: number | null }>) {
  const { t } = useI18n();
  const label = t(stageLabelKey(stage));
  const seen = order !== null;
  return (
    <li className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[3px] font-mono text-[0.9em] font-bold ${
          seen ? "border-ink bg-signal text-ink" : "border-dashed border-muted text-muted"
        }`}
      >
        {seen ? order : ""}
      </span>
      <span className={`min-w-0 break-words ${seen ? "" : "text-muted"}`}>
        {seen ? t("graveyard.card.lamp_seen", { label, order }) : t("graveyard.card.lamp_unseen", { label })}
      </span>
    </li>
  );
}

function MoreText({ trail, explanation }: Pick<TombstoneView, "trail" | "explanation">) {
  const { t } = useI18n();
  return (
    <details className="group">
      <summary className="flex cursor-pointer list-none items-center gap-2 font-bold [&::-webkit-details-marker]:hidden" style={{ minHeight: 56 }}>
        {t("graveyard.card.more")}
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" className="transition-transform duration-200 group-open:rotate-180">
          <path d="M5 9 L12 16 L19 9" />
        </svg>
      </summary>
      <div className="flex flex-col gap-3 pb-2">
        <ol aria-label={t("graveyard.card.lamps_label")} className="flex flex-col gap-2">
          {STAGES.map((stage) => {
            const at = trail.indexOf(stage);
            return <Lamp key={stage} stage={stage} order={at < 0 ? null : at + 1} />;
          })}
        </ol>
        <ul className="flex list-disc flex-col gap-1 pl-6">
          {explanation.map((key) => (
            <li key={key}>{t(explanationKey(key))}</li>
          ))}
        </ul>
      </div>
    </details>
  );
}

export function Tombstone({ tombstone, stamp = true }: TombstoneProps) {
  const { t } = useI18n();
  const id = useId();
  const { family, maxStage, trail, explanation, day, source } = tombstone;
  const tone = stageTone(maxStage);
  return (
    <article aria-labelledby={`${id}-name`} className="relative h-full pr-3.5">
      <TollTicket tone={tone} className="flex h-full flex-col gap-3">
        <header className="flex items-center gap-4">
          <FamilyRoundel family={family} tone={tone} />
          <h2 id={`${id}-name`} className="min-w-0 font-heading font-bold leading-tight">
            {t(familyKey(family))}
          </h2>
        </header>
        <p className="flex items-center gap-3 font-bold">
          <StagePictogram stage={maxStage} size={48} className="shrink-0" />
          <span>{t("graveyard.card.stage_line", { n: maxStage, label: t(stageLabelKey(maxStage)) })}</span>
        </p>
        <TrailStrip trail={trail} />
        <MoreText trail={trail} explanation={explanation} />
        <footer className="mt-auto flex items-center flex-wrap justify-between gap-3 border-t-[3px] border-dashed border-ink pt-3">
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span>{t("graveyard.page.caught_at")}</span>
            <time dateTime={day} className="font-mono text-[0.9em] font-bold">
              {day}
            </time>
            {source === "replay" ? <span className="font-bold">{t("graveyard.page.from_replay")}</span> : null}
          </p>
          {stamp ? <Stamp text={t("graveyard.card.buried")} tone="danger" className="shrink-0" /> : null}
        </footer>
      </TollTicket>
    </article>
  );
}
