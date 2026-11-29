import { useI18n } from "../i18n/I18nProvider.tsx";
import { StepFrame } from "./StepFrame.tsx";

export function ForWhomStep({ onChoose, onSkip }: Readonly<{ onChoose: (forParent: boolean) => void; onSkip: () => void }>) {
  const { t } = useI18n();
  return (
    <StepFrame step="for_whom" titleKey="setup.for.title" onSkip={onSkip}>
      <div className="flex flex-col gap-3">
        <button type="button" onClick={() => onChoose(true)} className="station-button">
          {t("setup.for.parent")}
        </button>
        <p className="opacity-80">{t("setup.for.parent_hint")}</p>
        <button type="button" onClick={() => onChoose(false)} className="station-button">
          {t("setup.for.me")}
        </button>
      </div>
    </StepFrame>
  );
}
