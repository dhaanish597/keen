import { useI18n } from "../i18n/I18nProvider.tsx";
import { StepFrame } from "./StepFrame.tsx";

export function DoneStep({ onFinish }: Readonly<{ onFinish: () => void }>) {
  const { t } = useI18n();
  return (
    <StepFrame step="done" titleKey="setup.done.title">
      <p>{t("setup.done.body")}</p>
      <button type="button" onClick={onFinish} className="station-button">
        {t("setup.done.action")}
      </button>
    </StepFrame>
  );
}
