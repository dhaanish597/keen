import { useI18n } from "../../i18n/I18nProvider.tsx";
import { QrCode } from "../../setup/QrCode.tsx";
import type { CopyNote } from "./replay-announce.ts";

const BUTTON =
  "border-4 border-bone px-5 text-xl font-bold text-bone hover:bg-cabinet focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-focus-night";

export type FamilyViewOfferProps = Readonly<{
  url: string;
  showPlayWithout: boolean;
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

/**
 * The demo guardian's link: open it in a second tab on this tap (never before), copy it, or scan it
 * from a phone. Playing without it stays possible (replay-graveyard 2.3).
 */
export function FamilyViewOffer({ url, showPlayWithout, onOpen, onPlayWithout, note, onNote, copy = browserCopy }: FamilyViewOfferProps) {
  const { t } = useI18n();
  const onCopy = (): void => void copy(url).then(() => onNote("copied"), () => onNote("failed"));
  return (
    <section aria-labelledby="replay-family" className="flex flex-col gap-3">
      <h2 id="replay-family" className="sr-only">{t("replay.family_view")}</h2>
      <button type="button" onClick={onOpen} className={BUTTON} style={{ minHeight: 56 }}>{t("replay.family_view")}</button>
      <p className="text-lg text-cloak">{t("replay.family_view.hint")}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={onCopy} className={BUTTON} style={{ minHeight: 56 }}>{t("replay.copy_link")}</button>
        {showPlayWithout ? <button type="button" onClick={onPlayWithout} className={BUTTON} style={{ minHeight: 56 }}>{t("replay.play_without")}</button> : null}
      </div>
      <p className="min-h-6 text-lg">{note === null ? "" : t(note === "copied" ? "replay.copied" : "replay.copy_failed")}</p>
      <p className="break-all text-base text-cloak" aria-label={t("replay.link_label")}><code className="font-mono">{url}</code></p>
      <div className="bg-white p-2"><QrCode text={url} labelKey="replay.qr" /></div>
    </section>
  );
}
