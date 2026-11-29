// Standby for a paired browser (seance-view R2): names each station, polls for a live call and joins it.
import { useEffect, useState } from "react";
import { GuardianStandbyArt } from "../../art/guardian-standby.tsx";
import { Family } from "../../art/index.ts";
import { useAnnounceMessages } from "../../a11y/Announcer.tsx";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { StoredGuardian } from "../../switchboard/guardian-store.ts";
import { saveToken } from "../token-store.ts";
import { useStandby, type LiveOffer } from "../useStandby.ts";
import { SeanceFrame } from "./SeanceFrame.tsx";
import { UnpairBrowser } from "./UnpairBrowser.tsx";
export type JoinFn = (offer: LiveOffer) => void;
export type StandbyProps = Readonly<{ fetchFn?: typeof fetch; join?: JoinFn; storage?: Storage }>;
/** The live token is kept for the page (sessionStorage), and the address never carries it. */
export const joinCall: JoinFn = (offer) => {
  saveToken(window.sessionStorage, offer.sessionId, offer.token, offer.expiresAt, false);
  window.location.assign(`/seance/${offer.sessionId}`);
};
/** The long explanation of pairing: one short line is visible, the rest sits behind a big "More". */
function PairingHelp() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-center gap-3 font-bold"><Family size={36} className="shrink-0 text-exchange" />{t("seance.standby.none_short")}</p>
      <details className="plate">
        <summary className="flex cursor-pointer items-center font-bold" style={{ minHeight: 56 }}>{t("seance.more")}</summary>
        <p className="pt-2">{t("seance.pair.none")}</p>
      </details>
    </div>
  );
}
function Watching(props: Readonly<{ guardian: StoredGuardian; onDone: (g: StoredGuardian) => void } & StandbyProps>) {
  const { t } = useI18n();
  const { guardian, onDone, fetchFn, storage } = props;
  return (
    <div className="plate flex flex-col gap-3">
      <p className="flex items-center gap-3 font-bold"><Family size={36} className="shrink-0 text-exchange" />{t("seance.standby.watching", { nickname: guardian.nickname })}</p>
      <UnpairBrowser guardian={guardian} onDone={onDone} {...(fetchFn ? { fetchFn } : {})} {...(storage ? { storage } : {})} />
    </div>
  );
}
export function StandbyBody(props: StandbyProps) {
  const { t } = useI18n();
  const { keys, live, unpaired, forget } = useStandby({ ...(props.fetchFn ? { fetchFn: props.fetchFn } : {}), ...(props.storage ? { storage: props.storage } : {}) });
  const join = props.join ?? joinCall;
  const [done, setDone] = useState<readonly string[]>([]);
  const last = done.at(-1) ?? null;
  useAnnounceMessages([
    unpaired ? { id: "standby:unpaired", say: (tr) => tr("seance.unpaired") } : null,
    last === null ? null : { id: `standby:done:${done.length}`, say: (tr) => tr("seance.unpair.done", { nickname: last }) },
  ]);
  const unpairedHere = (guardian: StoredGuardian): void => {
    forget(guardian.stationId);
    setDone((names) => [...names, guardian.nickname]);
  };
  const only = live.length === 1 ? live[0] : undefined;
  useEffect(() => { if (only !== undefined) join(only); }, [only, join]);
  return (
    <div className="flex flex-col gap-4">
      {live.length > 1 ? (
        <div className="flex flex-col gap-3">
          <p className="font-bold">{t("seance.standby.choose")}</p>
          {live.map((offer) => (
            <button key={offer.stationId} type="button" className="btn-plate w-full" style={{ minHeight: 64 }} onClick={() => join(offer)}>
              {t("seance.standby.join", { nickname: offer.nickname })}
            </button>
          ))}
        </div>
      ) : null}
      {unpaired ? <p className="plate font-bold">{t("seance.unpaired")}</p> : null}
      {done.map((nickname, i) => <p key={`${i}:${nickname}`} className="plate font-bold">{t("seance.unpair.done", { nickname })}</p>)}
      {keys.length === 0 ? <PairingHelp /> : keys.map((k) => (
        <Watching key={k.stationId} guardian={k} onDone={unpairedHere} {...(props.fetchFn ? { fetchFn: props.fetchFn } : {})} {...(props.storage ? { storage: props.storage } : {})} />
      ))}
    </div>
  );
}
export function SeanceStandby(props: StandbyProps) {
  const { t } = useI18n();
  return (
    <SeanceFrame>
      <section className="plate flex flex-col gap-4">
        <h1>{t("seance.standby.title")}</h1>
        <GuardianStandbyArt />
      </section>
      <StandbyBody {...props} />
    </SeanceFrame>
  );
}
