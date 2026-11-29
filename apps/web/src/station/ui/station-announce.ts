// What the station says through the screen's one polite region (calm-accessibility R6.1, R6.2).
// The words are the visible text's keys: the meter's summary, the family line, and the notes under it.
import type { Stage } from "@keen/engine";
import type { Message } from "../../a11y/Announcer.tsx";
import type { Params, TFunction } from "../../i18n/t.ts";
import type { StationViewState } from "../station-controller.ts";
import type { StationView } from "../runtime.ts";
/** The meter's line: the plain label, with "Step n of 5" once a stage is reached. */
export function stageSummary(t: TFunction, stage: Stage): string {
  const label = t(`stage.${stage}.plain`);
  return stage === 0 ? label : t("station.meter.summary", { n: stage, label });
}
/** Listening stopped on an error and a card or prompt stays open: said even while the card is up (H1). */
export const STOPPED_KEY = "station.listening.stopped";
/** The secret word could not be read, so no text is being sent (bugfix-secret-word-mask). */
export const SECRET_UNREADABLE_KEY = "station.secret.unreadable";
/** The screen may sleep: said below Stop in one small line (the other notes sit under the meter). */
export const WAKE_LOCK_KEY = "station.wakelock.failed";
export type NoteSpec = Readonly<{ key: string; params?: Params }>;
/** The notes under the meter, one slot each, null when there is nothing to say. */
export function noteSpecs(listening: StationViewState): readonly (NoteSpec | null)[] {
  return [
    listening.micDenied ? { key: "station.mic.denied" } : null,
    listening.speechSupported ? null : { key: "station.speech.unsupported" },
    listening.fatalError ? { key: "station.fatal", params: { code: listening.fatalError } } : null,
    listening.stoppedOpen ? { key: STOPPED_KEY } : null,
    listening.speechNoteKey ? { key: listening.speechNoteKey } : null,
    listening.offlineSpeech ? { key: "station.offline.speech" } : null,
    listening.wakeLock === "failed" || listening.wakeLock === "unsupported" ? { key: WAKE_LOCK_KEY } : null,
  ];
}
const noteMessage = (spec: NoteSpec | null, quiet: boolean): Message | null =>
  spec === null ? null : { id: `note:${spec.key}:${JSON.stringify(spec.params ?? {})}`, quiet, say: (t) => t(spec.key, spec.params) };
/**
 * Slots, in order: stage, the family line the runtime raised, then the notes. While the keen card is
 * open the card speaks through its role, so the stage and the notes it hides are quiet.
 */
export function stationMessages(listening: StationViewState, view: StationView, keenOpen: boolean): readonly (Message | null)[] {
  const stage = view.station.displayedStage;
  const announce = view.announce;
  return [
    { id: `stage:${stage}`, quiet: keenOpen, say: (t) => stageSummary(t, stage) },
    announce === null ? null : { id: `family:${announce}`, say: (t) => t(announce) },
    ...noteSpecs(listening).map((spec) => noteMessage(spec, keenOpen && spec?.key !== STOPPED_KEY)),
    view.secretUnreadable ? noteMessage({ key: SECRET_UNREADABLE_KEY }, keenOpen) : null,
  ];
}
