import type { Lang } from "@keen/engine";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { ShownTurn } from "../scripted-source.ts";

/** The call as it unfolds: each turn's text appears as it starts, whether or not a voice reads it. */
export function CallLog({ turns, lang }: Readonly<{ turns: readonly ShownTurn[]; lang: Lang }>) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="replay-call" className="flex flex-col gap-2">
      <h2 id="replay-call" className="font-heading text-2xl font-bold">{t("replay.call.title")}</h2>
      <ol lang={lang} className="flex flex-col gap-2 text-lg">
        {turns.map((turn) => (
          <li key={turn.index} data-speaker={turn.speaker}>
            <span className="mr-2 font-bold text-cloak">{t(`replay.turn.${turn.speaker}`)}:</span>
            {turn.text}
          </li>
        ))}
      </ol>
    </section>
  );
}
