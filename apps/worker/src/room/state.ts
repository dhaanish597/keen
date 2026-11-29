// Types for the pure room reducer. `RoomState` is the only thing that survives hibernation:
// it holds the guardians and their alert timing (R10.4), never a socket.
import type { Lang } from "@keen/engine";
import type { AlertStage, ClientMessage, RoomVerdict, ServerMessage } from "@keen/engine/switchboard";
export type Role = "station" | "guardian";
export type GuardianKind = "telegram" | "seance" | "demo";
export type SocketStats = Readonly<{ invalid: number; windowStart: number; count: number }>;
export type SocketRef = Readonly<{
  id: string; role: Role; gid: string | null; sessionId: string; stats: SocketStats;
}>;
export type RoomMeta = Readonly<{
  sessionId: string; stationId: string | null; nickname: string; mode: "live" | "demo";
  lang: Lang; origin: string; createdAt: number; expiresAt: number;
}>;
export type GuardianSeed = Readonly<{ gid: string; kind: GuardianKind; chatId: number | null; lang: Lang }>;
export type RoomGuardian = Readonly<GuardianSeed & {
  lastAlertAt: number | null; lastAlertStage: number; lastAlertId: string | null;
  lastConfirmed: boolean; resentStage: number; pendingStage: number; lastHangupAt: number | null;
}>;
export type Utterance = Readonly<{ id: string; t: number; text: string }>;
export type HangupRef = Readonly<{ id: string; gid: string }>;
export type Session = Readonly<{
  meta: RoomMeta; guardians: readonly RoomGuardian[]; verdict: RoomVerdict | null;
  highestCrossedStage: number; notified: boolean; transcript: readonly Utterance[];
  hangups: readonly HangupRef[];
}>;
export type RoomState = Session | null; // null: no session
export type RoomEvent =
  | Readonly<{ kind: "init"; meta: RoomMeta; guardians: readonly GuardianSeed[] }>
  | Readonly<{ kind: "add_guardian"; guardian: GuardianSeed }>
  | Readonly<{ kind: "remove_guardian"; gid: string }>
  | Readonly<{ kind: "connect"; socket: SocketRef }>
  | Readonly<{ kind: "disconnect"; socket: SocketRef }>
  | Readonly<{ kind: "message"; socket: SocketRef; raw: string }>
  | Readonly<{ kind: "telegram_hangup"; sessionId: string; gid: string; chatId: number }>
  | Readonly<{ kind: "telegram_result"; gid: string; alertId: string; ok: boolean }>
  | Readonly<{ kind: "live_for"; gid: string }>
  | Readonly<{ kind: "is_live"; sessionId: string }>
  | Readonly<{ kind: "end" }>
  | Readonly<{ kind: "alarm" }>;
export type SendTarget = "station" | "all" | Readonly<{ gid: string }> | Readonly<{ socket: string }>;
export type CloseTarget = "all" | Readonly<{ gid: string }> | Readonly<{ socket: string }>;
export type Effect =
  | Readonly<{ kind: "send"; to: SendTarget; message: ServerMessage }>
  | Readonly<{ kind: "close"; to: CloseTarget; code: number }>
  | Readonly<{ kind: "telegram_taar"; gid: string; chatId: number; alertId: string; stage: AlertStage; lang: Lang }>
  | Readonly<{ kind: "set_alarm"; at: number | null }>
  | Readonly<{ kind: "delete_all" }>
  | Readonly<{ kind: "socket_stats"; socket: string; stats: SocketStats }>;
export type Reply =
  | Readonly<{ kind: "hangup"; result: "sent" | "offline" | "expired" | "ignored" }>
  | Readonly<{ kind: "live_for"; value: Readonly<{ sessionId: string; expiresAt: number }> | null }>
  | Readonly<{ kind: "is_live"; value: boolean }>;
/** `wipePending`: a delete failed and the old session must go before anything else (M3). */
export type StepEnv = Readonly<{ now: number; newId: () => string; sockets: readonly SocketRef[]; wipePending?: boolean }>;
export type StepOut = Readonly<{ state: RoomState; effects: readonly Effect[]; reply?: Reply }>;
export type { ClientMessage };
export const CLOSE = { normal: 1000, policy: 1008, replaced: 4001, unpaired: 4003, ended: 4010 } as const;
export const ALERT_WINDOW_MS = 60_000;
export const HANGUP_WINDOW_MS = 10_000;
export const MAX_GUARDIANS = 5;
export const MAX_INVALID = 10;
export const MAX_PER_MINUTE = 120;
export const EMPTY_STATS: SocketStats = { invalid: 0, windowStart: 0, count: 0 };
export const channelOf = (kind: GuardianKind): "telegram" | "seance" => (kind === "telegram" ? "telegram" : "seance");
export const hasSocket = (sockets: readonly SocketRef[], gid: string): boolean =>
  sockets.some((s) => s.role === "guardian" && s.gid === gid);
export const isReachable = (g: GuardianSeed, sockets: readonly SocketRef[]): boolean =>
  g.chatId !== null || hasSocket(sockets, g.gid);
export const stationOnline = (sockets: readonly SocketRef[]): boolean => sockets.some((s) => s.role === "station");
export function seedToGuardian(seed: GuardianSeed): RoomGuardian {
  // -1: no alert yet. Stage 0 is a real alert (a taar raised by risk alone), so 0 cannot mean "none".
  return { ...seed, lastAlertAt: null, lastAlertStage: -1, lastAlertId: null, lastConfirmed: false,
    resentStage: -1, pendingStage: -1, lastHangupAt: null };
}
