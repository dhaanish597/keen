import type { CSSProperties } from "react";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { useHold } from "./useHold.ts";

export const KEEN_ACTION_MIN_PX = 64;

export type HoldActionProps = Readonly<{
  labelKey: string;
  onComplete: () => void;
  /** Marks the control that receives focus when the card opens. */
  primary: boolean;
}>;

/** A button closed only by a 2 s hold. Progress is text and a fill, never colour alone. The hint is plain text: the dialog's role announces the card (R6.4). */
export function HoldAction({ labelKey, onComplete, primary }: HoldActionProps) {
  const { t } = useI18n();
  const { progress, holding, handlers } = useHold(onComplete);
  const percent = Math.round(progress * 100);
  return (
    <div className="flex flex-col gap-2">
      <div data-testid="keen-hold-rim" className="keen-rim" style={{ "--hold": `${percent}%` } as CSSProperties}>
      <button
        type="button"
        {...handlers}
        {...(primary ? { "data-keen-primary": "" } : {})}
        className="relative w-full select-none overflow-hidden rounded-lg border-4 border-mourning bg-paper px-4 text-[28px] font-bold text-ink touch-none"
        style={{ minHeight: KEEN_ACTION_MIN_PX, WebkitTouchCallout: "none" }}
      >
        <span
          aria-hidden="true"
          data-testid="keen-hold-fill"
          className="absolute inset-y-0 left-0 bg-ink/20"
          style={{ width: `${percent}%` }}
        />
        <span className="relative">{t(labelKey)}</span>
        {holding ? (
          <span aria-hidden="true" className="relative ml-3">
            {t("keen.card.hold_progress", { percent })}
          </span>
        ) : null}
      </button>
      </div>
      <p className="min-h-6 text-[22px] text-ink">
        {holding ? t("keen.card.hold_hint") : ""}
      </p>
    </div>
  );
}
