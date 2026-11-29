import type { Stage } from "@keen/engine";
// What changed on a screen, as i18n keys (R6.2, R6.3). The keys are the ones the visible text uses,
// so the screen reader hears what the screen shows. Pure: the Announcer does the writing.
export type AnnounceState = Readonly<{
  stage: Stage;
  /** The cut-in line's key, or "" when none has been shown. */
  cutIn: string;
  familyAlerted: boolean;
  familyJoined: number;
  degraded: boolean;
  connection: "online" | "offline" | "reconnecting";
  /** A Replay progress key, or null. */
  progress: string | null;
  /** A Graveyard result key, or null. */
  result: string | null;
}>;
const CONNECTION_KEY = { online: null, offline: "station.offline.speech", reconnecting: "seance.conn.connecting" } as const;
type Field = (prev: AnnounceState, next: AnnounceState) => string | null;
// Fixed order. A field that changed to "nothing to say" (alert cleared, degraded off) adds no key.
const FIELDS: readonly Field[] = [
  (a, b) => (a.stage !== b.stage && b.stage > 0 ? `stage.${b.stage}.plain` : null),
  (a, b) => (a.cutIn !== b.cutIn && b.cutIn !== "" ? b.cutIn : null),
  (a, b) => (a.familyAlerted !== b.familyAlerted && b.familyAlerted ? "station.family.alerted" : null),
  (a, b) => (b.familyJoined > a.familyJoined ? "station.family.joined" : null),
  (a, b) => (a.degraded !== b.degraded && b.degraded ? "station.badge.local" : null),
  (a, b) => (a.connection !== b.connection ? CONNECTION_KEY[b.connection] : null),
  (a, b) => (a.progress !== b.progress ? b.progress : null),
  (a, b) => (a.result !== b.result ? b.result : null),
];
/** One key for each field that changed and now has text. The first state (prev null) gives none. */
export function announcementsFor(prev: AnnounceState | null, next: AnnounceState): readonly string[] {
  if (prev === null) return [];
  return FIELDS.flatMap((field) => {
    const key = field(prev, next);
    return key === null ? [] : [key];
  });
}
