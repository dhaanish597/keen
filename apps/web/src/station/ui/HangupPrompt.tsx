import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { PhoneHandset } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { returnFocus } from "../../a11y/focus-return.ts";
import { trapTab } from "../../keen/focus-trap.ts";
import { HoldAction } from "../../keen/HoldAction.tsx";
/**
 * "Please hang up now. Your family asked." One action, closed only by a 2 s hold. Keen never ends,
 * mutes or dials the call: the person hangs up, then holds to say so. The title is spoken once by
 * `stationStep`; this component only shows it.
 */
export function HangupPrompt({ onDismiss }: Readonly<{ onDismiss: () => void }>) {
  const { t } = useI18n();
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ref.current?.querySelector<HTMLElement>("[data-keen-primary]")?.focus();
    return () => returnFocus(opener);
  }, []);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === "Escape") event.preventDefault();
    else if (event.key === "Tab" && ref.current) trapTab(event, ref.current);
  };
  return (
    <div
      ref={ref}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      onKeyDown={onKeyDown}
      className="fixed inset-x-0 bottom-0 z-40 flex flex-col gap-4 border-t-8 border-mourning bg-paper p-5 text-ink"
    >
      <div className="flex items-center gap-3">
        <PhoneHandset size={44} />
        <h2 id={`${id}-title`} className="text-[32px] font-bold leading-tight">{t("hangup.prompt.title")}</h2>
      </div>
      <p id={`${id}-body`} className="text-[28px]">{t("hangup.prompt.body")}</p>
      <HoldAction labelKey="hangup.prompt.action" onComplete={onDismiss} primary />
    </div>
  );
}
