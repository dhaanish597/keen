import { useI18n } from "../i18n/I18nProvider.tsx";
import { useHold } from "../keen/useHold.ts";

export type HoldButtonProps = Readonly<{
  labelKey: string;
  hintKey: string;
  onComplete: () => void;
  disabled?: boolean;
}>;

/**
 * A danger plate that acts only after a 2 s hold, by pointer, touch or Enter and Space, so a tap cannot
 * delete anything. Progress is the rim filling in yellow, clockwise from the top left, and the hint
 * "Keep holding" is written out while the hold lasts.
 */
export function HoldButton({ labelKey, hintKey, onComplete, disabled = false }: HoldButtonProps) {
  const { t } = useI18n();
  const { progress, holding, handlers } = useHold(onComplete);
  const percent = Math.round(progress * 100);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button" {...handlers} disabled={disabled} data-progress={percent}
        className="btn-plate plate-danger relative w-full touch-none select-none"
        style={{ WebkitTouchCallout: "none" }}
      >
        <svg aria-hidden="true" focusable="false" width="100%" height="100%" className="pointer-events-none absolute inset-0">
          <rect
            x="3" y="3" rx="9" pathLength={100} fill="none" stroke="var(--color-signal)" strokeWidth="6"
            strokeDasharray={`${percent} 100`} style={{ width: "calc(100% - 6px)", height: "calc(100% - 6px)" }}
          />
        </svg>
        <span className="relative">{t(labelKey)}</span>
      </button>
      <p className="min-h-6 font-bold">{holding ? t(hintKey) : ""}</p>
    </div>
  );
}
