// "Bury this script" (replay-graveyard 7.1, 7.3, 7.4): shown once a call that reached stage 3 or more is
// over. The preview is the exact card `/graveyard` would draw, and the one line under it says what is
// sent: that card, and no words from the call.
import { FAMILY_OR_UNKNOWN, type FamilyGuess } from "@keen/engine";
import { useAnnounceMessages } from "../../a11y/Announcer.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { CallEnd } from "../../station/runtime.ts";
import { familyKey } from "../keys.ts";
import { useBury } from "../useBury.ts";
import { Tombstone } from "./Tombstone.tsx";

export type BuryOfferProps = Readonly<{ callEnd: CallEnd | null; source: "live" | "replay"; fetchFn?: typeof fetch }>;

const BUTTON =
  "border-[3px] border-current px-5 text-xl font-bold focus-visible:outline-4 focus-visible:outline-offset-4 aria-disabled:opacity-60";
const TARGET = { minHeight: 56 } as const;
const liveFetch: typeof fetch = (...args) => fetch(...args);

export function BuryOffer({ callEnd, source, fetchFn = liveFetch }: BuryOfferProps) {
  const { t } = useI18n();
  const bury = useBury({ callEnd, source, fetchFn, now: () => Date.now() });
  const { tombstone, status } = bury;
  const key = status === "sent" ? "graveyard.bury.pending" : status === "failed" ? "graveyard.bury.failed" : status === "sending" ? "graveyard.bury.sending" : null;
  useAnnounceMessages([key === null ? null : { id: `bury:${key}`, say: (tr) => tr(key) }]);
  if (tombstone === null) return null;
  return (
    <section aria-labelledby="bury-title" data-testid="bury-offer" className="flex flex-col gap-3 border-t-2 border-current pt-4">
      <h2 id="bury-title" className="font-heading text-2xl font-bold">{t("graveyard.bury.title")}</h2>
      <p>{t("graveyard.bury.offer")}</p>
      <label className="flex flex-col gap-1">
        <span>{t("graveyard.bury.family_label")}</span>
        <select
          className="station-input [&>option]:bg-paper [&>option]:text-ink" value={tombstone.family} disabled={status === "sent" || status === "sending"}
          onChange={(event) => bury.setFamily(event.target.value as FamilyGuess)}
        >
          {FAMILY_OR_UNKNOWN.map((family) => <option key={family} value={family}>{t(familyKey(family))}</option>)}
        </select>
      </label>
      <p>{t("graveyard.bury.preview")}</p>
      <Tombstone tombstone={tombstone} />
      <p>{t("graveyard.bury.only_this")}</p>
      <p className="min-h-6">{key === null ? "" : t(key)}</p>
      {status === "sent" ? null : (
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => void bury.send()} aria-disabled={status === "sending" ? true : undefined} className={BUTTON} style={TARGET}>{t("graveyard.bury.send")}</button>
          <button type="button" onClick={bury.dismiss} className={BUTTON} style={TARGET}>{t("graveyard.bury.not_now")}</button>
        </div>
      )}
    </section>
  );
}
