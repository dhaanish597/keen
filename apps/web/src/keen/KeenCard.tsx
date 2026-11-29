import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { returnFocus } from "../a11y/focus-return.ts";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { useReducedMotion } from "../hooks/useReducedMotion.ts";
import { KeenGlyph } from "../art/station-keen-glyph.tsx";
import { HoldAction, KEEN_ACTION_MIN_PX } from "./HoldAction.tsx";
import { trapTab } from "./focus-trap.ts";

export { KEEN_ACTION_MIN_PX };

export type KeenCardProps = Readonly<{
  headlineKey: string;
  lineKeys: readonly [string, string];
  params?: Readonly<Record<string, string>>;
  /** A small folklore label under the headline (guardian view only). */
  secondaryLabelKey?: string;
  action: Readonly<{ labelKey: string; kind: "hold_close" | "press"; onActivate: () => void; disabled?: boolean }>;
  /** Label of the hold area under a press action (the séance's "close a false alarm"). */
  closeLabelKey?: string;
  onClose: () => void;
  /** Official help stays in reach on the station: the help footer. */
  footer?: ReactNode;
}>;

/** Moves focus into the card on open and gives it back to the opener on close. */
function useCardFocus(card: React.RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    card.current?.querySelector<HTMLElement>("[data-keen-primary]")?.focus();
    return () => returnFocus(opener);
  }, [card]);
}

function PressAction({ labelKey, onActivate, disabled }: Readonly<{ labelKey: string; onActivate: () => void; disabled: boolean }>) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      data-keen-primary=""
      onClick={disabled ? undefined : onActivate}
      aria-disabled={disabled || undefined}
      className={`w-full border-4 border-mourning bg-ink px-4 text-[28px] font-bold text-paper${disabled ? " opacity-60" : ""}`}
      style={{ minHeight: KEEN_ACTION_MIN_PX }}
    >
      {t(labelKey)}
    </button>
  );
}

function CardText(props: Pick<KeenCardProps, "headlineKey" | "lineKeys" | "params" | "secondaryLabelKey"> & { id: string }) {
  const { headlineKey, lineKeys, params, secondaryLabelKey, id } = props;
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-4">
      <span data-testid="keen-glyph" className="self-start"><KeenGlyph /></span>
      <h2 id={`${id}-head`} className="font-bold leading-tight" style={{ fontSize: 44 }}>
        {t(headlineKey, params)}
      </h2>
      {secondaryLabelKey ? <p className="text-[22px] text-graphite">{t(secondaryLabelKey)}</p> : null}
      <p id={`${id}-l1`} className="text-[28px] leading-snug">{t(lineKeys[0], params)}</p>
      <p id={`${id}-l2`} className="text-[28px] leading-snug">{t(lineKeys[1], params)}</p>
    </div>
  );
}

/** The stage-5 mourning card: three lines and one action. Only a 2 s hold closes it (P34). */
export function KeenCard(props: KeenCardProps) {
  const { action, onClose, footer } = props;
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useCardFocus(ref);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Escape") event.preventDefault();
    else if (event.key === "Tab" && ref.current) trapTab(event, ref.current);
  };
  const pressMode = action.kind === "press";
  return (
    <div
      ref={ref}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={`${id}-head`}
      aria-describedby={`${id}-l1 ${id}-l2`}
      onKeyDown={onKeyDown}
      className={`fixed inset-0 z-50 flex flex-col justify-between gap-6 overflow-y-auto border-mourning bg-paper p-6 text-ink${reduced ? "" : " keen-card-fade"}`}
      style={{ borderStyle: "solid", borderWidth: 16 }}
    >
      <CardText {...props} id={id} />
      <div className="flex flex-col gap-4">
        {pressMode ? <PressAction labelKey={action.labelKey} onActivate={action.onActivate} disabled={action.disabled === true} /> : null}
        <HoldAction
          labelKey={pressMode ? (props.closeLabelKey ?? "keen.card.action") : action.labelKey}
          onComplete={onClose}
          primary={!pressMode}
        />
      </div>
      {footer ?? null}
    </div>
  );
}
