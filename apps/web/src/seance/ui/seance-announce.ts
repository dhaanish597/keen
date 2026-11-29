// What the séance says through the screen's one polite region (calm-accessibility R6.1, R6.2): the
// stage, the Hang up now note, and the connection note. The words are the visible text's keys.
import type { Lang } from "@keen/engine";
import type { Message } from "../../a11y/Announcer.tsx";
import type { HangupAvailability, HangupStatus } from "../core/hangup-gate.ts";
import type { SeanceState } from "../core/seance-state.ts";
const STATUS_KEY: Readonly<Record<Exclude<HangupStatus, "idle">, string>> = {
  sent: "seance.hangup.sent", seen: "seance.hangup.seen", unconfirmed: "seance.hangup.unconfirmed",
};
/** The line under Hang up now, or null. The keen card's second line shows the same status. */
export function hangupNoteKey(status: HangupStatus, availability: HangupAvailability): string | null {
  if (status !== "idle") return STATUS_KEY[status];
  if (availability === "offline") return "seance.hangup.offline";
  return availability === "wait" ? "seance.hangup.wait" : null;
}
/** The time of the last update, as the reconnecting note writes it. */
export const updateTime = (lastUpdateAt: number | null, lang: Lang): string =>
  lastUpdateAt === null ? "–" : new Date(lastUpdateAt).toLocaleTimeString(lang);
function connectionMessage(state: SeanceState, lang: Lang): Message | null {
  const { conn, lastUpdateAt } = state;
  if (conn === "open") return null;
  if (lastUpdateAt === null && conn === "connecting") return { id: "conn:connecting", say: (t) => t("seance.conn.connecting") };
  return { id: "conn:reconnecting", say: (t) => t("seance.conn.reconnecting", { time: updateTime(lastUpdateAt, lang) }) };
}
/** Slots, in order: stage, the Hang up now note, the connection note. */
export function seanceMessages(state: SeanceState, availability: HangupAvailability, lang: Lang): readonly (Message | null)[] {
  const stage = state.displayedStage;
  const note = hangupNoteKey(state.hangup.status, availability);
  const nickname = state.nickname ?? "";
  return [
    stage === 0 ? null : { id: `stage:${stage}`, say: (t) => t("seance.meter.announce", { stage, label: t(`stage.${stage}.plain`) }) },
    note === null ? null : { id: `hangup:${note}`, say: (t) => t(note, { nickname }) },
    connectionMessage(state, lang),
  ];
}
