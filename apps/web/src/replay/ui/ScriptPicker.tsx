import type { DemoScript } from "@keen/engine";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { familyKey } from "../../graveyard/keys.ts";

const BUTTON =
  "w-full border-4 border-bone px-4 py-3 text-left text-bone hover:bg-cabinet focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-focus-night";

export type ScriptPickerProps = Readonly<{ scripts: readonly DemoScript[]; onPick: (script: DemoScript) => void }>;

/** The shipped demo calls by title, family and language, the default first. */
export function ScriptPicker({ scripts, onPick }: ScriptPickerProps) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="replay-pick" className="flex flex-col gap-3">
      <h2 id="replay-pick" className="font-heading text-2xl font-bold">{t("replay.pick")}</h2>
      <ul className="flex flex-col gap-3">
        {scripts.map((script, index) => (
          <li key={script.id}>
            <button type="button" onClick={() => onPick(script)} className={BUTTON} style={{ minHeight: 56 }} data-script={script.id}>
              <span className="block text-xl font-bold">{t(script.demo.titleKey)}</span>
              <span className="block text-lg text-cloak">
                {script.family === "benign" ? t("replay.script.benign") : t(familyKey(script.family))}
                {" · "}
                {t("replay.script.language", { language: t(`setup.language.${script.lang}`) })}
                {index === 0 ? ` · ${t("replay.script.default")}` : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
