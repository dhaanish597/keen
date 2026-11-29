import { Family } from "../art/index.ts";
import { Person } from "../art/station-pictos.tsx";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { ChoicePlate } from "./ChoicePlate.tsx";
import { StepFrame } from "./StepFrame.tsx";
export function ForWhomStep({ onChoose, onSkip }: Readonly<{ onChoose: (forParent: boolean) => void; onSkip: () => void }>) {
  const { t } = useI18n();
  return (
    <StepFrame step="for_whom" titleKey="setup.for.title" onSkip={onSkip}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <ChoicePlate icon={<Family size={56} />} label={t("setup.for.parent")} onClick={() => onChoose(true)} />
          <p>{t("setup.for.parent_hint")}</p>
        </div>
        <ChoicePlate icon={<Person size={56} />} label={t("setup.for.me")} onClick={() => onChoose(false)} />
      </div>
    </StepFrame>
  );
}
