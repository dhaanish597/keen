// Standby for a paired browser (seance-view R2): names each station, polls for a live call and joins it.
import { useEffect, useState } from "react";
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
      {unpaired ? <p>{t("seance.unpaired")}</p> : null}
      {done.map((nickname, i) => <p key={`${i}:${nickname}`}>{t("seance.unpair.done", { nickname })}</p>)}
      {keys.length === 0 ? <p>{t("seance.pair.none")}</p> : keys.map((k) => (
        <div key={k.stationId} className="flex flex-col gap-3">
          <p>{t("seance.standby.watching", { nickname: k.nickname })}</p>
          <UnpairBrowser guardian={k} onDone={unpairedHere} {...(props.fetchFn ? { fetchFn: props.fetchFn } : {})} {...(props.storage ? { storage: props.storage } : {})} />
        </div>
      ))}
      {live.length > 1 ? (
        <>
          <p>{t("seance.standby.choose")}</p>
          {live.map((offer) => (
            <button key={offer.stationId} type="button" className="station-button" style={{ minHeight: 56 }} onClick={() => join(offer)}>
              {t("seance.standby.join", { nickname: offer.nickname })}
            </button>
          ))}
        </>
      ) : null}
    </div>
  );
}
export function SeanceStandby(props: StandbyProps) {
  const { t } = useI18n();
  return (
    <SeanceFrame>
      <h1 className="font-heading text-2xl font-semibold">{t("seance.standby.title")}</h1>
      <StandbyBody {...props} />
    </SeanceFrame>
  );
}
