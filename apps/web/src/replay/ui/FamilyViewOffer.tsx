import { useState } from "react";
import { Family, Plate } from "../../art/index.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { QrCode } from "../../setup/QrCode.tsx";
import type { CopyNote } from "./replay-announce.ts";
const PRIMARY = "btn-plate";
const SECOND = "btn-plate !bg-plate !text-ink";
const TARGET = { minHeight: 64 } as const;
export type FamilyViewOfferProps = Readonly<{
  url: string;
  showPlayWithout: boolean;
  /** While the call runs: one button, no hint. */
  compact?: boolean;
  onOpen: () => void;
  onPlayWithout: () => void;
  /** The copy result is the run's state, so its Announcer can say it once (R6.1). */
  note: CopyNote;
  onNote: (note: Exclude<CopyNote, null>) => void;
  copy?: (text: string) => Promise<void>;
}>;
/** A browser with no clipboard API (or an insecure page) rejects, and the page says so. */
const browserCopy = (text: string): Promise<void> =>
  navigator.clipboard === undefined ? Promise.reject(new Error("no clipboard")) : navigator.clipboard.writeText(text);
const wide = (): boolean => typeof window.matchMedia === "function" && window.matchMedia("(min-width: 1024px)").matches;
/**
 * The demo guardian's link, on a plate with the Family picto: open it in a second tab on this tap (never
 * before), copy it, or scan the QR code from a phone. Playing without it stays possible (replay-graveyard 2.3).
 */
export function FamilyViewOffer({ url, showPlayWithout, compact = false, onOpen, onPlayWithout, note, onNote, copy = browserCopy }: FamilyViewOfferProps) {
  const { t } = useI18n();
  const [open] = useState(wide);
  const onCopy = (): void => void copy(url).then(() => onNote("copied"), () => onNote("failed"));
  return (
    <Plate role="region" className="flex flex-col gap-3 !px-5" aria-labelledby="replay-family">
      <h2 id="replay-family" className="sr-only">{t("replay.family_view")}</h2>
      <div className="flex items-center gap-3">
        <Family size={56} className="shrink-0" />
        {compact ? null : <p className="text-xl">{t("replay.family_view.hint")}</p>}
        {compact ? <button type="button" onClick={onOpen} className={`${PRIMARY} flex-1`} style={TARGET}>{t("replay.family_view")}</button> : null}
      </div>
      {compact ? null : <button type="button" onClick={onOpen} className={PRIMARY} style={TARGET}>{t("replay.family_view")}</button>}
      {showPlayWithout && !compact ? <button type="button" onClick={onPlayWithout} className={SECOND} style={TARGET}>{t("replay.play_without")}</button> : null}
      {note === null ? null : <p className="text-lg font-bold">{t(note === "copied" ? "replay.copied" : "replay.copy_failed")}</p>}
      <details open={open && !compact} className="plate !p-0">
        <summary className="cursor-pointer px-4 py-3 text-lg font-bold" style={{ minHeight: 56 }}>{t("replay.link.more")}</summary>
        <div className="flex flex-col items-start gap-3 px-4 pb-4">
          <button type="button" onClick={onCopy} className={SECOND} style={TARGET}>{t("replay.copy_link")}</button>
          <div className="bg-white p-2"><QrCode text={url} labelKey="replay.qr" /></div>
          <p className="break-all font-mono text-base" aria-label={t("replay.link_label")}><code>{url}</code></p>
        </div>
      </details>
    </Plate>
  );
}
