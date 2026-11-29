import { useId, useState } from "react";
import { useAnnounceMessages } from "../../a11y/Announcer.tsx";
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
  if (unpaired !== null) return <p>{t("seance.unpair.done", { nickname: unpaired })}</p>;
  return guardian ? <UnpairBrowser guardian={guardian} onDone={(g) => setUnpaired(g.nickname)} /> : null;
}
/** Language, calm mode, sound and (only when asked) the pair offer. It sits in a menu, never in the main action area. */
export function SeanceMenu(props: Readonly<{ showPairOffer: boolean; /** This browser's own key for the station, when it has one. */ guardian?: StoredGuardian | null }>) {
  const { t, lang } = useI18n();
  const { settings, update } = useSettings();
  const [open, setOpen] = useState(false);
  const [panel, name] = [useId(), useId()];
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button" className="station-secondary self-start" style={{ minHeight: 56 }}
        aria-expanded={open} aria-controls={panel} onClick={() => setOpen((v) => !v)}
      >
        {t("seance.menu.open")}
      </button>
      {open ? (
        <div id={panel} className="flex flex-col gap-4 border-2 border-current/40 p-3">
          <fieldset role="radiogroup" aria-labelledby={`${name}-lang`} className="flex flex-col gap-2">
            <legend id={`${name}-lang`} className="font-semibold">{t("seance.menu.language")}</legend>
            {LANGS.map((code) => (
              <label key={code} className="flex items-center gap-3" style={{ minHeight: 56 }}>
                <input type="radio" name={`${name}-l`} checked={lang === code} onChange={() => update({ lang: code })} className="h-6 w-6" />
                <span lang={code}>{t(`seance.menu.lang.${code}`)}</span>
              </label>
            ))}
          </fieldset>
          <label className="flex items-center gap-3" style={{ minHeight: 56 }}>
            <input
              type="checkbox" role="switch" aria-checked={settings.calm} checked={settings.calm}
              onChange={(event) => update({ calm: event.target.checked })} className="h-6 w-6"
            />
            <span>{t("seance.menu.calm")}</span>
            <span className="ml-auto font-semibold">{t(settings.calm ? "seance.menu.calm_on" : "seance.menu.calm_off")}</span>
          </label>
          <SoundSetting />
          {props.showPairOffer ? <p>{t("seance.pair.offer")}</p> : null}
          <UnpairSlot guardian={props.guardian} />
        </div>
      ) : null}
    </div>
  );
}
