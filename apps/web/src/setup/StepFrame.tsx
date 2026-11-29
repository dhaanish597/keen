import { useEffect, useRef, type ReactNode } from "react";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { StationFrame } from "../station/ui/StationFrame.tsx";
import { ASKING_STEPS, SETUP_STEPS, type SetupStep } from "./steps.ts";

export type StepFrameProps = Readonly<{
  step: SetupStep;
  titleKey: string;
  children: ReactNode;
  /** Every asking step can be skipped. */
  onSkip?: () => void;
}>;

/** One setup screen: step count, a heading that takes focus, the step, and Skip for now. */
export function StepFrame({ step, titleKey, children, onSkip }: StepFrameProps) {
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const n = SETUP_STEPS.indexOf(step) + 1;
  return (
    <StationFrame>
      {step !== "done" ? <p className="opacity-80">{t("setup.step", { n, total: ASKING_STEPS })}</p> : null}
      <h1 ref={heading} tabIndex={-1} className="font-heading text-[32px] font-semibold outline-none">
        {t(titleKey)}
      </h1>
      {children}
      {onSkip ? (
        <button type="button" onClick={onSkip} className="station-secondary" style={{ minHeight: 56 }}>
          {t("setup.skip")}
        </button>
      ) : null}
    </StationFrame>
  );
}
