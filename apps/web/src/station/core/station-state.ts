import type { EngineEvent, Stage, Verdict } from "@keen/engine";
import { NO_KEEN, type KeenFlags } from "../../keen/keen-flags.ts";
import type { CutInLine } from "../../switchboard/cut-in-line.ts";
import type { PersistSnapshot } from "./persist.ts";
/** One thing the station says or plays. The line behind `key` is chosen when it starts. */
export type SpeechJob = Readonly<{ kind: "cut_in" | "hangup" | "keen" | "tone"; key: string }>;
/** How a line was resolved: a recording, the family's recording, speech synthesis, or only shown as text. */
export type LineSource = "operator" | "family" | "tts" | "text";
/** `text`: the cut-in resolved to text because no voice was available, so it was shown, not spoken. */
export type CutInStatus = "idle" | "waiting" | "spoken" | "shown" | "text";
export type StationState = Readonly<{
  sessionId: string | null;
  displayedStage: Stage;
  risk: number;
  cutIn: Readonly<{ status: CutInStatus; waitUntil: number | null; line: CutInLine | null }>;
  /** A guardian was really notified (switchboard `guardian_notified`). */
  notified: boolean;
  reachable: number;
  joined: boolean;
  degraded: boolean;
  speaking: SpeechJob | null;
  queue: readonly SpeechJob[];
  /** Recognition is paused for speech and not yet resumed. */
  paused: boolean;
  hangupPrompt: boolean;
  /** A hang-up request arrived while the keen card was open: the card's headline changes. */
  keenHangup: boolean;
  keen: KeenFlags;
  offlineSpeech: boolean;
  /** The state was seeded from a reload snapshot that no session has claimed yet (H2). */
  restored: boolean;
  /** The open keen card came from a snapshot of another session: it shows until held closed. */
  carriedCard: boolean;
  /**
   * The stage the snapshot held. It is not shown: an idle station has no live session, so its meter reads 0. It counts
   * only if a session with the snapshot's own id opens (bugfix-stale-station-snapshot).
   */
  carriedStage: Stage;
}>;
export type StationEvent =
  | Readonly<{ kind: "session"; sessionId: string | null; guardians: number }>
  | Readonly<{ kind: "restore"; snapshot: PersistSnapshot }>
  | Readonly<{ kind: "verdict"; verdict: Verdict; events: readonly EngineEvent[] }>
  | Readonly<{ kind: "notified" }>
  | Readonly<{ kind: "presence"; reachable: number; joined: boolean }>
  | Readonly<{ kind: "hangup_request"; id: string }>
  | Readonly<{ kind: "hangup_dismissed" }>
  | Readonly<{ kind: "keen_closed" }>
  | Readonly<{ kind: "speech_done"; source?: LineSource }>
  | Readonly<{ kind: "tick" }>
  | Readonly<{ kind: "analyze"; degraded: boolean }>
  | Readonly<{ kind: "speech_network"; down: boolean }>
  | Readonly<{ kind: "end" }>;
export type StationEffect =
  | Readonly<{ kind: "speak"; job: SpeechJob }>
  | Readonly<{ kind: "pause_recognition" }>
  | Readonly<{ kind: "resume_recognition" }>
  | Readonly<{ kind: "send_ack"; ref: string }>
  | Readonly<{ kind: "persist"; snapshot: PersistSnapshot }>
  | Readonly<{ kind: "clear_persist" }>
  | Readonly<{ kind: "announce"; key: string }>;
export type StationOut = Readonly<{ state: StationState; effects: readonly StationEffect[] }>;
export const INITIAL_STATION: StationState = {
  sessionId: null,
  displayedStage: 0,
  risk: 0,
  cutIn: { status: "idle", waitUntil: null, line: null },
  notified: false,
  reachable: 0,
  joined: false,
  degraded: false,
  speaking: null,
  queue: [],
  paused: false,
  hangupPrompt: false,
  keenHangup: false,
  keen: NO_KEEN,
  offlineSpeech: false,
  restored: false,
  carriedCard: false,
  carriedStage: 0,
};
export const toSnapshot = (s: StationState): PersistSnapshot => ({
  sessionId: s.sessionId,
  // A restored session's stage waits in carriedStage until that session reopens; saving only the
  // displayed 0 would lose it on a second reload (P29, CI seed -1305927134).
  displayedStage: Math.max(s.displayedStage, s.carriedStage) as PersistSnapshot["displayedStage"],
  cutIn: s.cutIn.status,
  keen: s.keen,
});
export const sameSnapshot = (a: PersistSnapshot, b: PersistSnapshot): boolean =>
  a.sessionId === b.sessionId && a.displayedStage === b.displayedStage && a.cutIn === b.cutIn &&
  a.keen.fired === b.keen.fired && a.keen.closed === b.keen.closed;
