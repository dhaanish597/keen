import { Board } from "../art/index.ts";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { StepFrame } from "./StepFrame.tsx";
export function DoneStep({ onFinish }: Readonly<{ onFinish: () => void }>) {
  const { t } = useI18n();
  return (
    <StepFrame step="done" titleKey="setup.done.title">
      <Board className="mx-auto max-w-sm" />
      <p>{t("setup.done.body")}</p>
      <button type="button" onClick={onFinish} className="btn-plate w-full">
        {t("setup.done.action")}
      </button>
    </StepFrame>
  );
}
