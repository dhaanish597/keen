// The guardian's live view of one call (seance-view). It wires `useSeance` and the guardian keen to
// the screens; every decision is in the cores they call.
import { useEffect, useState } from "react";
import { NoRecording } from "../../art/index.ts";
import { useAnnounceMessages } from "../../a11y/Announcer.tsx";
import { useSettings } from "../../settings/SettingsProvider.tsx";
import { clearGuardian, listGuardians } from "../../switchboard/guardian-store.ts";
import { useI18n } from "../../i18n/I18nProvider.tsx";
import { SeanceKeen } from "../SeanceKeen.tsx";
import { loadToken, tokenIds } from "../token-store.ts";
import { useSeance, type UseSeanceOptions } from "../useSeance.ts";
import { useSeanceKeen } from "../useSeanceKeen.ts";
import { Atmosphere } from "./Atmosphere.tsx";
import { HangupButton } from "./HangupButton.tsx";
import { RiskPanel } from "./RiskPanel.tsx";
import { SeanceFrame } from "./SeanceFrame.tsx";
import { SeanceMenu } from "./SeanceMenu.tsx";
import { SeanceEnded } from "./SeanceStates.tsx";
import { SeanceMeter } from "./SeanceMeter.tsx";
import { seanceMessages, updateTime } from "./seance-announce.ts";
import { Switchboard } from "./Switchboard.tsx";
import { TaarBanner } from "./TaarBanner.tsx";
import { Transcript } from "./Transcript.tsx";
import { atmosphereFor } from "../core/atmosphere.ts";
import { useReducedMotion } from "../../hooks/useReducedMotion.ts";
import type { SeanceState } from "../core/seance-state.ts";
export type SeancePageProps = Readonly<{
  sessionId: string;
  token: string | null;
  /** Test seams: socket, fetch, storage and clock. */
  seanceOptions?: Partial<UseSeanceOptions>;
}>;
const SENTINEL = "\uE000";
function ConnectionNote(props: Readonly<{ state: SeanceState }>) {
  const { t, lang } = useI18n();
  const { conn, lastUpdateAt } = props.state;
  if (conn === "open") return null;
  if (lastUpdateAt === null && conn === "connecting") return <p>{t("seance.conn.connecting")}</p>;
  const time = updateTime(lastUpdateAt, lang);
  const [before = "", after = ""] = t("seance.conn.reconnecting", { time: SENTINEL }).split(SENTINEL);
  return <p>{before}<span className="font-mono">{time}</span>{after}</p>;
}
type Ids = ReturnType<typeof tokenIds>;
/** 4003: this guardian was unpaired, so the browser forgets the key for that station (R9.4). */
function useForgetUnpaired(state: SeanceState, ids: Ids): void {
  useEffect(() => {
    if (state.end !== "unpaired") return;
    const stationId = ids?.stationId ?? listGuardians(window.localStorage).find((g) => g.gid === (state.selfGid ?? ids?.gid))?.stationId;
    if (stationId !== undefined) clearGuardian(window.localStorage, stationId);
  }, [state.end, state.selfGid, ids]);
}
function SeanceHeader(props: Readonly<{ state: SeanceState }>) {
  const { t } = useI18n();
  const { state } = props;
  const own = state.selfGid === null ? null : listGuardians(window.localStorage).find((g) => g.gid === state.selfGid) ?? null;
  const hasKey = own !== null;
  return (
    <header className="plate flex flex-col gap-2">
      <h1>
        {state.nickname === null ? t("seance.title") : t("seance.header", { nickname: state.nickname })}
      </h1>
      {state.mode === "demo" ? <p className="plate-signal rounded-md border-[3px] border-ink px-3 py-1 font-bold">{t("seance.demo.label")}</p> : null}
      <ConnectionNote state={state} />
      <SeanceMenu showPairOffer={state.mode === "live" && state.selfGid !== null && !hasKey} guardian={own} />
    </header>
  );
}
export function SeancePage(props: SeancePageProps) {
  const { settings } = useSettings();
  const { t, lang } = useI18n();
  const reduced = useReducedMotion();
  const keen = useSeanceKeen({ sessionId: props.sessionId, sound: settings.sound });
  const seance = useSeance({ sessionId: props.sessionId, token: props.token, onKeen: keen.trigger, ...props.seanceOptions });
  const { state } = seance;
  const [ids] = useState(() => tokenIds(props.token ?? loadToken(window.sessionStorage, props.sessionId, Date.now())));
  useForgetUnpaired(state, ids);
  useAnnounceMessages(seanceMessages(state, seance.availability, lang));
  if (state.end !== null) return <SeanceEnded end={state.end} />;
  const nickname = state.nickname ?? "";
  const atmosphere = atmosphereFor(state.displayedStage, { calm: settings.calm, reducedMotion: reduced });
  return (
    <SeanceFrame backdrop={<Atmosphere atmosphere={atmosphere} />}>
      <SeanceHeader state={state} />
      <TaarBanner taar={state.taar} nickname={state.nickname} onRendered={seance.bannerRendered} />
      <HangupButton nickname={nickname} status={state.hangup.status} availability={seance.availability} onPress={seance.pressHangup} />
      <SeanceMeter stage={state.displayedStage} />
      <RiskPanel risk={state.risk} stage={state.displayedStage} explanation={state.explanation} />
      <Switchboard jacks={state.jacks} ring={atmosphere.ringJacks} still={settings.calm || reduced} />
      <Transcript lines={state.lines} underline={atmosphere.pressureUnderline} />
      <p className="flex items-center gap-3 px-1 text-muted"><NoRecording size={36} className="shrink-0 text-ink" /><span className="seance-small">{t("seance.privacy")}</span></p>
      {keen.state.open ? (
        <SeanceKeen
          nickname={nickname} hangupStatus={state.hangup.status} availability={seance.availability}
          soundLocked={keen.state.soundPending} onHangup={seance.pressHangup} onClose={keen.close}
        />
      ) : null}
    </SeanceFrame>
  );
}
