import type { Lang } from "@keen/engine";
import { Language } from "../art/index.ts";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { LanguagePlates } from "./LanguagePlates.tsx";
import { StepFrame } from "./StepFrame.tsx";
export function LanguageStep({ onChoose, onSkip }: Readonly<{ onChoose: (lang: Lang) => void; onSkip: () => void }>) {
  const { t } = useI18n();
  return (
    <StepFrame step="language" titleKey="setup.language.title" onSkip={onSkip} icon={<Language size={56} />}>
      <LanguagePlates label={t("consent.language")} onChoose={onChoose} />
    </StepFrame>
  );
}
