// The shapes the station runtime takes in and gives out.
import type { CallSummary, Lang } from "@keen/engine";
import type { EngineTrace } from "../replay/trace.ts";
import type { LineSource, SpeechJob, StationEvent, StationState } from "./core/station-step.ts";
import type { SessionPort, Heard } from "./station-controller.ts";
import type { RoomConnection } from "./room.ts";

/**
 * What the runtime knows about the family's secret word. While it is `loading` or `unreadable` the runtime releases no text
 * (bugfix-secret-word-mask, Expected 5). `none` means there is no word to hide.
 */
export type SecretState =
  | Readonly<{ kind: "loading" | "none" | "unreadable" }>
  | Readonly<{ kind: "ready"; spellings: readonly string[] }>;
/** What the browser does for the runtime. */
export interface StationEffects {
  /** Plays one job and resolves when it is over. A line says how it was resolved, so a text-only line is not called spoken. */
  speak(job: SpeechJob): Promise<LineSource | void>;
  pauseRecognition(): void;
  resumeRecognition(): void;
}
/** What a call leaves behind when it ends: keys only, plus the token the tombstone is sent with. */
export type CallEnd = Readonly<{ summary: CallSummary | null; token: string | null; lang: Lang }>;
export type RuntimeDeps = Readonly<{
  now: () => number;
  lang: () => Lang;
  room: RoomConnection;
  fetchFn: typeof fetch;
  /** sessionStorage: the reload snapshot. Null when the page has none. */
  sessionStorage: Storage | null;
  effects: StationEffects;
  newId: () => string;
  /** Replay: every step the engine ran and every analyze call, as the objects they returned. */
  onTrace?: (trace: EngineTrace) => void;
  /** Called once as a call that opened a session is cleared, before its memory is dropped. */
  beforeClear?: (end: CallEnd) => void;
  /** What is known about the secret word at the start. A runtime without a private store (Replay, most tests) has none. */
  secret?: SecretState;
  /** Analyze calls per session. A live station keeps the scheduler's own limit. */
  maxAnalyze?: number;
  /** The room ended the session (the 60-minute alarm, a replacement, or this station's own end). */
  onSessionEnded?: (reason: "station" | "replaced" | "expired") => void;
}>;
export type StationView = Readonly<{
  station: StationState;
  /** The last three released (redacted) texts, for the transcript panel. */
  transcript: readonly string[];
  /** A live session and socket exist: the family can be reached. */
  sessionOpen: boolean;
  /** The i18n key of the latest status line for the polite live region. */
  announce: string | null;
  /** The secret word could not be read: no text is being sent, and the screen says so. */
  secretUnreadable: boolean;
}>;
export interface StationRuntime {
  readonly port: SessionPort;
  onFinal(heard: Heard): void;
  /** Drives the hold-back timer, the analyze scheduler and the cut-in wait. Call about every 250 ms. */
  tick(): void;
  reset(): void;
  /** Sets what is known about the secret word. Finals held back meanwhile are masked and released when it is known. */
  setSecret(state: SecretState): void;
  /** One spelling, or none. */
  setSecretWord(word: string | null): void;
  dispatch(event: StationEvent): void;
  getView(): StationView;
  subscribe(listener: () => void): () => void;
}

