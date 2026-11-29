// The screens after a call: ended, replaced, expired and unpaired (seance-view R9). None of them
// reconnects by itself, and each keeps the help footer through SeanceFrame.
import { useI18n } from "../../i18n/I18nProvider.tsx";
import type { SeanceEnd } from "../core/seance-state.ts";
import { SeanceFrame } from "./SeanceFrame.tsx";
import { StandbyBody, type StandbyProps } from "./SeanceStandby.tsx";
import { listGuardians } from "../../switchboard/guardian-store.ts";
const TITLE: Readonly<Record<SeanceEnd, string>> = {
  ended: "seance.ended.title", replaced: "seance.ended.replaced_title", expired: "seance.expired.title", unpaired: "seance.unpaired.title",
};
const BODY: Readonly<Record<SeanceEnd, string>> = {
  ended: "seance.ended.deleted", replaced: "seance.ended.replaced", expired: "seance.expired", unpaired: "seance.unpaired",
};
export function SeanceEnded(props: Readonly<{ end: SeanceEnd }> & StandbyProps) {
  const { t } = useI18n();
  const paired = props.end === "replaced" && listGuardians(props.storage ?? window.localStorage).length > 0;
  return (
    <SeanceFrame>
      <h1 className="font-heading text-2xl font-semibold" tabIndex={-1}>{t(TITLE[props.end])}</h1>
      <p className="text-lg">{t(BODY[props.end])}</p>
      {paired ? <StandbyBody {...props} /> : null}
    </SeanceFrame>
  );
}
