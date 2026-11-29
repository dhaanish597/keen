import { useId, useState } from "react";
import { useAnnounceMessages } from "../../a11y/Announcer.tsx";
import { Gear, Language } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { useSettings } from "../../settings/SettingsProvider.tsx";
import { SoundSetting } from "../../settings/SoundSetting.tsx";
import type { Lang } from "@keen/engine";
import type { StoredGuardian } from "../../switchboard/guardian-store.ts";
import { UnpairBrowser } from "./UnpairBrowser.tsx";
const LANGS: readonly Lang[] = ["en", "hi", "ta"];
/** This browser's own unpair action, and the line that replaces it once it has run. */
function UnpairSlot({ guardian }: Readonly<{ guardian: StoredGuardian | null | undefined }>) {
  const { t } = useI18n();
  const [unpaired, setUnpaired] = useState<string | null>(null);
  useAnnounceMessages([unpaired === null ? null : { id: "menu:unpaired", say: (tr) => tr("seance.unpair.done", { nickname: unpaired }) }]);
  if (unpaired !== null) return <p className="font-bold">{t("seance.unpair.done", { nickname: unpaired })}</p>;
  return guardian ? <UnpairBrowser guardian={guardian} onDone={(g) => setUnpaired(g.nickname)} /> : null;
}
/** Three language plates; the chosen one is lit (signal fill), and the choice is a real radio. */
function LanguagePlates({ name }: Readonly<{ name: string }>) {
  const { t, lang } = useI18n();
  const { update } = useSettings();
  return (
    <fieldset role="radiogroup" aria-labelledby={`${name}-lang`} className="flex flex-col gap-2">
      <legend id={`${name}-lang`} className="flex items-center gap-3 pb-2 font-bold"><Language size={36} className="shrink-0 text-exchange" />{t("seance.menu.language")}</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {LANGS.map((code) => (
          <label key={code} className="plate flex cursor-pointer items-center justify-center gap-2 px-2 font-bold has-[:checked]:bg-signal" style={{ minHeight: 56 }}>
            <input type="radio" name={`${name}-l`} checked={lang === code} onChange={() => update({ lang: code })} className="h-6 w-6 shrink-0" />
            <span lang={code}>{t(`seance.menu.lang.${code}`)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
function CalmSwitch() {
  const { t } = useI18n();
  const { settings, update } = useSettings();
  return (
    <label className="plate flex cursor-pointer items-center gap-4" style={{ minHeight: 64 }}>
      <input
        type="checkbox" role="switch" aria-checked={settings.calm} checked={settings.calm}
        onChange={(event) => update({ calm: event.target.checked })} className="switch-plate"
      />
      <span className="flex min-w-0 flex-col">
        <span className="font-bold">{t("seance.menu.calm")}</span>
        <span className="seance-small font-bold text-muted">{t(settings.calm ? "seance.menu.calm_on" : "seance.menu.calm_off")}</span>
      </span>
    </label>
  );
}
/** Language, calm mode, sound and (only when asked) the pair offer. It sits in a menu, never in the main action area. */
export function SeanceMenu(props: Readonly<{ showPairOffer: boolean; /** This browser's own key for the station, when it has one. */ guardian?: StoredGuardian | null }>) {
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  const [panel, name] = [useId(), useId()];
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button" className="plate flex items-center gap-3 self-start font-bold" style={{ minHeight: 56 }}
        aria-expanded={open} aria-controls={panel} onClick={() => setOpen((v) => !v)}
      >
        <Gear size={32} className="shrink-0 text-exchange" />
        {t("seance.menu.open")}
      </button>
      {open ? (
        <div id={panel} className="flex flex-col gap-4 rounded-lg border-[3px] border-line p-3">
          <LanguagePlates name={name} />
          <CalmSwitch />
          <SoundSetting />
          {props.showPairOffer ? <p>{t("seance.pair.offer")}</p> : null}
          <UnpairSlot guardian={props.guardian} />
        </div>
      ) : null}
    </div>
  );
}
