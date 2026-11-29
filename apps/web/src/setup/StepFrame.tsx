import { useEffect, useRef, type ReactNode } from "react";
import { JackLamp } from "../art/index.ts";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { StationFrame } from "../station/ui/StationFrame.tsx";
import { ASKING_STEPS, SETUP_STEPS, type SetupStep } from "./steps.ts";
export type StepFrameProps = Readonly<{
  step: SetupStep;
  titleKey: string;
  children: ReactNode;
  /** A pictogram drawn beside the heading. */
  icon?: ReactNode;
  /** Every asking step can be skipped. */
  onSkip?: () => void;
}>;
/** One jack lamp per asking step: lit up to and including this one. The text beside it stays for screen readers. */
function StepLamps({ n }: Readonly<{ n: number }>) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="step-lamps">
      <span aria-hidden="true" className="flex gap-1.5">
        {Array.from({ length: ASKING_STEPS }, (_, i) => (
          <JackLamp key={i} size={28} state={i < n ? "lit" : "off"} tone="exchange" />
        ))}
      </span>
      <p className="whitespace-nowrap text-[18px] font-bold">{t("setup.step", { n, total: ASKING_STEPS })}</p>
    </div>
  );
}
/** One setup screen: lamps for progress, a heading that takes focus, the step, and Skip for now. */
export function StepFrame({ step, titleKey, children, icon, onSkip }: StepFrameProps) {
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const n = SETUP_STEPS.indexOf(step) + 1;
  return (
    <StationFrame>
      {step !== "done" ? <StepLamps n={n} /> : null}
      <div className="flex items-center gap-4">
        {icon ? <span aria-hidden="true" className="flex-none">{icon}</span> : null}
        <h1 ref={heading} tabIndex={-1} className="font-heading text-[40px] font-semibold leading-tight outline-none focus-heading">
          {t(titleKey)}
        </h1>
      </div>
      {children}
      {onSkip ? (
        <button type="button" onClick={onSkip} className="plate plate-button">
          {t("setup.skip")}
        </button>
      ) : null}
    </StationFrame>
  );
}
