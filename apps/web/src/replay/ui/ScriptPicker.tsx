import type { DemoScript } from "@keen/engine";
import { Stamp, TollTicket } from "../../art/index.ts";
import { FamilyPicto, Tick, familyBand } from "../../art/replay-family.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
export type ScriptPickerProps = Readonly<{ scripts: readonly DemoScript[]; onPick: (script: DemoScript) => void }>;
const BUTTON = "flex w-full flex-col gap-2 text-left focus-visible:rounded-lg";
function Ticket({ script, first, onPick }: Readonly<{ script: DemoScript; first: boolean; onPick: (script: DemoScript) => void }>) {
  const { t } = useI18n();
  const benign = script.family === "benign";
  return (
    <TollTicket tone={familyBand(script.family)}>
      <button type="button" onClick={() => onPick(script)} className={BUTTON} style={{ minHeight: 64 }} data-script={script.id}>
        <span className="flex items-center gap-3">
          <span aria-hidden="true" className="shrink-0"><FamilyPicto family={script.family} size={48} /></span>
          <span className="text-2xl font-extrabold leading-tight">{t(script.demo.titleKey)}</span>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <span className="plate !px-3 !py-1 text-lg font-bold" data-language>{t("replay.script.language", { language: t(`setup.language.${script.lang}`) })}</span>
          {benign ? (
            <span className="inline-flex items-center gap-1 text-xl font-extrabold text-safe">
              <span data-tick className="inline-flex"><Tick size={28} /></span>
              {t("replay.script.benign")}
            </span>
          ) : null}
          {first ? <Stamp text={t("replay.script.default")} tone="danger" className="ml-auto text-lg" /> : null}
        </span>
      </button>
    </TollTicket>
  );
}
/** The shipped demo calls as card tickets, the default first and stamped. */
export function ScriptPicker({ scripts, onPick }: ScriptPickerProps) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="replay-pick" className="flex flex-col gap-4">
      <h2 id="replay-pick" className="font-heading text-3xl font-bold">{t("replay.pick")}</h2>
      <ul className="flex flex-col gap-5 pr-3">
        {scripts.map((script, index) => (
          <li key={script.id}><Ticket script={script} first={index === 0} onPick={onPick} /></li>
        ))}
      </ul>
    </section>
  );
}
