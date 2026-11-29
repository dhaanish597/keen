import type { Lang } from "@keen/engine";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { useSettings } from "../settings/SettingsProvider.tsx";
import { StepFrame } from "./StepFrame.tsx";

const LANGS: readonly Lang[] = ["en", "hi", "ta"];

export function LanguageStep({ onChoose, onSkip }: Readonly<{ onChoose: (lang: Lang) => void; onSkip: () => void }>) {
  const { t } = useI18n();
  const { settings } = useSettings();
  return (
    <StepFrame step="language" titleKey="setup.language.title" onSkip={onSkip}>
      <div className="flex flex-col gap-3">
        {LANGS.map((lang) => (
          <button
            key={lang}
            type="button"
            lang={lang}
            aria-pressed={settings.lang === lang}
            onClick={() => onChoose(lang)}
            className="station-button"
          >
            {t(`setup.language.${lang}`)}
          </button>
        ))}
      </div>
    </StepFrame>
  );
}
