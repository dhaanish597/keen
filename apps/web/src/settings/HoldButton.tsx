import { useI18n } from "../i18n/I18nProvider.tsx";
import { useHold } from "../keen/useHold.ts";
export type HoldButtonProps = Readonly<{
  labelKey: string;
  hintKey: string;
  onComplete: () => void;
  disabled?: boolean;
}>;
/**
 * A button that acts only after a 2 s hold, by pointer, touch or Enter and Space, so a tap cannot
 * delete anything. Progress is shown as text as well as a fill.
 */
export function HoldButton({ labelKey, hintKey, onComplete, disabled = false }: HoldButtonProps) {
  const { t } = useI18n();
  const { progress, holding, handlers } = useHold(onComplete);
  const percent = Math.round(progress * 100);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button" {...handlers} disabled={disabled}
        className="station-button relative touch-none select-none overflow-hidden disabled:opacity-60"
        style={{ WebkitTouchCallout: "none" }}
      >
        <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-current opacity-20" style={{ width: `${percent}%` }} />
        <span className="relative">{t(labelKey)}</span>
      </button>
      <p className="min-h-6">{holding ? t(hintKey) : ""}</p>
    </div>
  );
}
