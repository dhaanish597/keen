// One tombstone as a mourning card (replay-graveyard 10.2): paper, a black border, five lamps whose
// order is written as text, a plain stage label, explanation lines and the day in mono. It is built
// from keys alone, so each viewer reads it in their own language. The same card is the preview a user
// sees before burying a script.
import type { TombstoneSubmit } from "@keen/engine";
import { useId } from "react";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { explanationKey, familyKey, stageLabelKey } from "../keys.ts";

export type TombstoneView = Pick<TombstoneSubmit, "family" | "maxStage" | "trail" | "explanation" | "day" | "source">;
const STAGES = [1, 2, 3, 4, 5] as const;

function Lamp({ stage, order }: Readonly<{ stage: number; order: number | null }>) {
  const { t } = useI18n();
  const label = t(stageLabelKey(stage));
  const seen = order !== null;
  return (
    <li className="flex items-center gap-3">
      <span
        aria-hidden="true"
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-base font-bold ${
          seen ? "border-ink bg-amber-deep text-paper" : "border-graphite text-graphite"
        }`}
      >
        {seen ? order : ""}
      </span>
      <span className={`min-w-0 break-words ${seen ? "" : "text-graphite"}`}>
        {seen ? t("graveyard.card.lamp_seen", { label, order }) : t("graveyard.card.lamp_unseen", { label })}
      </span>
    </li>
  );
}

export function Tombstone({ tombstone }: Readonly<{ tombstone: TombstoneView }>) {
  const { t } = useI18n();
  const id = useId();
  const { family, maxStage, trail, explanation, day, source } = tombstone;
  return (
    <article
      aria-labelledby={`${id}-name`}
      className="flex flex-col gap-4 rounded-t-[2.5rem] border-4 border-mourning bg-paper p-5 pt-7 text-ink"
    >
      <header className="flex flex-col gap-1">
        <h2 id={`${id}-name`} className="font-heading text-2xl font-bold leading-tight">
          {t(familyKey(family))}
        </h2>
        <p className="text-lg">{t("graveyard.card.top_stage", { label: t(stageLabelKey(maxStage)) })}</p>
      </header>
      <ol aria-label={t("graveyard.card.lamps_label")} className="flex flex-col gap-2 text-lg">
        {STAGES.map((stage) => {
          const at = trail.indexOf(stage);
          return <Lamp key={stage} stage={stage} order={at < 0 ? null : at + 1} />;
        })}
      </ol>
      <ul className="flex list-disc flex-col gap-1 pl-6 text-lg">
        {explanation.map((key) => (
          <li key={key}>{t(explanationKey(key))}</li>
        ))}
      </ul>
      <footer className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t-2 border-mourning pt-3 text-base">
        <span>{t("graveyard.page.caught_at")}</span>
        <time dateTime={day} className="font-mono">
          {day}
        </time>
        {source === "replay" ? <span className="font-bold">{t("graveyard.page.from_replay")}</span> : null}
      </footer>
    </article>
  );
}
