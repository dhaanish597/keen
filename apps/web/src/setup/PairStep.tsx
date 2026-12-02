import { useState } from "react";
import type { GuardianSummary } from "@keen/engine/switchboard";
import { useAnnounceMessages } from "../a11y/Announcer.tsx";
import { Plate, Family, Telegram } from "../art/index.ts";
import { useI18n } from "../i18n/I18nProvider.tsx";
import { GuardianRow } from "./GuardianRow.tsx";
import { QrCode } from "./QrCode.tsx";
import { StepFrame } from "./StepFrame.tsx";
import { loadStation } from "./stations-client.ts";
import { usePairing } from "./usePairing.ts";
export type SharePayload = Readonly<{ title: string; url: string }>;
export type PairStepProps = Readonly<{
  fetchFn: typeof fetch;
  /** localStorage, where `keen.station` lives. */
  storage: Storage;
  onNext: () => void;
  onSkip: () => void;
  now?: () => number;
  /** The system share sheet, or null when the browser has none. */
  share?: ((data: SharePayload) => Promise<void>) | null;
  copy?: (text: string) => Promise<void>;
}>;
const browserShare = (): ((data: SharePayload) => Promise<void>) | null =>
  typeof navigator.share === "function" ? (data) => navigator.share(data) : null;
const browserCopy = (text: string): Promise<void> => navigator.clipboard.writeText(text);
function Guardians(props: Readonly<{ guardians: readonly GuardianSummary[]; onUnpair: (gid: string) => Promise<void> }>) {
  const { t } = useI18n();
  const hasTelegram = props.guardians.some((g) => g.channel === "telegram");
  return (
    <section className="flex flex-col gap-3">
      {props.guardians.length === 0 ? <p>{t("setup.pair.none")}</p> : (
        <ul aria-label={t("setup.pair.guardians")} className="flex flex-col gap-4">
          {props.guardians.map((g) => <GuardianRow key={g.gid} guardian={g} onUnpair={props.onUnpair} />)}
        </ul>
      )}
      {hasTelegram ? null : <p>{t("setup.pair.no_telegram")}</p>}
    </section>
  );
}
function CodePanel(props: Readonly<{ url: string; telegramUrl: string; onShare: () => void; copied: boolean }>) {
  const { t } = useI18n();
  return (
    <section className="flex flex-col gap-3">
      <Plate className="mx-auto w-full max-w-xs py-7">
        <QrCode text={props.url} />
      </Plate>
      <p>{t("setup.pair.expires")}</p>
      <button type="button" onClick={props.onShare} className="btn-plate w-full">{t("setup.pair.share")}</button>
      <p>{props.copied ? t("setup.pair.copied") : ""}</p>
      <a href={props.telegramUrl} target="_blank" rel="noopener noreferrer" className="plate plate-button">
        <Telegram size={36} />
        {t("setup.pair.telegram")}
      </a>
    </section>
  );
}
/** Pairing: a QR code and links for a fresh code, and who is already paired. Never any names. */
export function PairStep(props: PairStepProps) {
  const { t } = useI18n();
  const { fetchFn, storage, now = Date.now, share = browserShare(), copy = browserCopy } = props;
  const station = loadStation(storage);
  const { state, newCode, unpair } = usePairing(fetchFn, station, now);
  const [copied, setCopied] = useState(false);
  const pairing = state.pairing;
  const loading = station !== null && state.phase === "loading" && pairing === null;
  useAnnounceMessages([
    loading ? { id: "pair:loading", say: (tr) => tr("setup.pair.loading") } : null,
    state.expired ? { id: "pair:expired", say: (tr) => tr("setup.pair.expired") } : null,
    copied ? { id: "pair:copied", say: (tr) => tr("setup.pair.copied") } : null,
    // One id per arrival, so each family member who pairs is announced once and a later poll says nothing.
    state.arrived > 0 ? { id: `pair:paired:${state.arrived}`, say: (tr) => tr("setup.pair.paired") } : null,
  ]);
  const onShare = (): void => {
    if (pairing === null) return;
    const data = { title: t("setup.pair.share_title"), url: pairing.pairUrl };
    if (share !== null) void share(data).catch(() => undefined);
    else void copy(pairing.pairUrl).then(() => setCopied(true), () => undefined);
  };
  return (
    <StepFrame step="pair" titleKey="setup.pair.title" onSkip={props.onSkip} icon={<Family size={56} />}>
      <p>{t("setup.pair.intro")}</p>
      {station === null ? <p>{t("setup.pair.needs_station")}</p> : null}
      {loading ? <p>{t("setup.pair.loading")}</p> : null}
      {state.phase === "failed" && station !== null ? <p role="alert">{t("setup.pair.failed")}</p> : null}
      {pairing !== null && !state.expired ? (
        <CodePanel url={pairing.pairUrl} telegramUrl={pairing.telegramUrl} onShare={onShare} copied={copied} />
      ) : null}
      {state.expired ? <p>{t("setup.pair.expired")}</p> : null}
      {station !== null && (state.expired || state.phase === "failed") ? (
        <button type="button" onClick={newCode} className="plate plate-button">{t("setup.pair.new_code")}</button>
      ) : null}
      {state.guardians !== null ? <Guardians guardians={state.guardians} onUnpair={unpair} /> : null}
      <button type="button" onClick={props.onNext} className="btn-plate w-full">{t("setup.pair.next")}</button>
    </StepFrame>
  );
}
