// "Bury this script" (replay-graveyard 7.1, 7.3, 7.4): shown once a call that reached stage 3 or more is
// over. The preview is the exact card `/graveyard` would draw, and the one line under it says what is
// sent: that card, and no words from the call.
import { FAMILY_OR_UNKNOWN, type FamilyGuess } from "@keen/engine";
import { Plate, RedactionBar, Ticket } from "../../art/index.ts";
import { useAnnounceMessages } from "../../a11y/Announcer.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { CallEnd } from "../../station/runtime.ts";
import { familyKey } from "../keys.ts";
import { useBury } from "../useBury.ts";
import { Tombstone } from "./Tombstone.tsx";

export type BuryOfferProps = Readonly<{ callEnd: CallEnd | null; source: "live" | "replay"; fetchFn?: typeof fetch }>;

const TARGET = { minHeight: 64 } as const;
const liveFetch: typeof fetch = (...args) => fetch(...args);

type PickerProps = Readonly<{ family: FamilyGuess; disabled: boolean; onChange: (family: FamilyGuess) => void }>;

function FamilyPicker({ family, disabled, onChange }: PickerProps) {
  const { t } = useI18n();
  return (
    <label className="flex flex-col gap-1 font-bold">
      <span>{t("graveyard.bury.family_label")}</span>
      <select
        className="station-input bg-plate font-normal text-ink [&>option]:bg-paper [&>option]:text-ink" value={family}
        disabled={disabled} onChange={(event) => onChange(event.target.value as FamilyGuess)}
      >
        {FAMILY_OR_UNKNOWN.map((f) => <option key={f} value={f}>{t(familyKey(f))}</option>)}
      </select>
    </label>
  );
}

export function BuryOffer({ callEnd, source, fetchFn = liveFetch }: BuryOfferProps) {
  const { t } = useI18n();
  const bury = useBury({ callEnd, source, fetchFn, now: () => Date.now() });
  const { tombstone, status } = bury;
  const key = status === "sent" ? "graveyard.bury.pending" : status === "failed" ? "graveyard.bury.failed" : status === "sending" ? "graveyard.bury.sending" : null;
  useAnnounceMessages([key === null ? null : { id: `bury:${key}`, say: (tr) => tr(key) }]);
  if (tombstone === null) return null;
  return (
    <section aria-labelledby="bury-title" data-testid="bury-offer">
      <Plate className="flex flex-col gap-4 px-5! py-5">
        <div className="flex items-center gap-3">
          <Ticket size={48} className="shrink-0" />
          <h2 id="bury-title" className="font-heading font-bold">{t("graveyard.bury.title")}</h2>
        </div>
        <p>{t("graveyard.bury.offer")}</p>
        <FamilyPicker family={tombstone.family} disabled={status === "sent" || status === "sending"} onChange={bury.setFamily} />
        <p>{t("graveyard.bury.preview")}</p>
        <Tombstone tombstone={tombstone} stamp={false} />
        <p className="flex items-center gap-3 font-bold">
          <RedactionBar size={40} className="shrink-0" />
          <span>{t("graveyard.bury.only_this")}</span>
        </p>
        <p className="min-h-6">{key === null ? "" : t(key)}</p>
        {status === "sent" ? null : (
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => void bury.send()} aria-disabled={status === "sending" ? true : undefined} className="btn-plate" style={TARGET}>{t("graveyard.bury.send")}</button>
            <button type="button" onClick={bury.dismiss} className="btn-plate bg-plate text-ink" style={TARGET}>{t("graveyard.bury.not_now")}</button>
          </div>
        )}
      </Plate>
    </section>
  );
}
