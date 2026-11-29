// The séance's state and effects (seance-view design). One reducer, `seanceStep`, turns room
// messages, connection changes, presses and ticks into this state plus effects for the page to run.
import type { ExplanationKey, Stage } from "@keen/engine";
import type { AlertStage, ClientMessage, ServerMessage } from "@keen/engine/switchboard";
import { IDLE_GATE, type HangupGate } from "./hangup-gate.ts";
import type { SeancePersist } from "./persist.ts";
import type { Line } from "./transcript.ts";
export type Jack = Readonly<{ gid: string; channel: "seance" | "telegram"; joined: boolean; self: boolean }>;
export type SeanceEnd = "ended" | "replaced" | "expired" | "unpaired";
export type Conn = "connecting" | "open" | "reconnecting";
export type Taar = Readonly<{ alertId: string; stage: AlertStage }>;
export type SeanceState = Readonly<{
  sessionId: string; mode: "live" | "demo" | null; nickname: string | null; selfGid: string | null;
  expiresAt: number | null;
  conn: Conn; failedConnects: number; downSince: number | null; lastUpdateAt: number | null;
  statusAsked: boolean; statusHoldUntil: number;
  displayedStage: Stage; risk: number | null; explanation: readonly ExplanationKey[];
  lines: readonly Line[]; nextSeq: number; jacks: readonly Jack[];
  taar: Taar | null; ackedAlertIds: readonly string[];
  keenRaised: boolean; hangup: HangupGate; end: SeanceEnd | null;
}>;
export type SeanceEvent =
  | Readonly<{ kind: "server"; message: ServerMessage }>
  | Readonly<{ kind: "conn"; state: "open" | "closed"; code?: number }>
  | Readonly<{ kind: "status"; result: "live" | "ended" | "unauthorized" | "failed" }>
  | Readonly<{ kind: "hangup_pressed" }>
  | Readonly<{ kind: "banner_rendered"; alertId: string }>
  | Readonly<{ kind: "tick" }>
  | Readonly<{ kind: "restored"; snapshot: SeancePersist | null }>;
export type SeanceEffect =
  | Readonly<{ kind: "send"; message: ClientMessage }>
  | Readonly<{ kind: "persist"; snapshot: SeancePersist }>
  | Readonly<{ kind: "clear_token" }>
  | Readonly<{ kind: "check_status" }>
  | Readonly<{ kind: "keen" }>;
export type StepOut = Readonly<{ state: SeanceState; effects: readonly SeanceEffect[] }>;
export function initialSeanceState(sessionId: string, now: number): SeanceState {
  return {
    sessionId, mode: null, nickname: null, selfGid: null, expiresAt: null,
    conn: "connecting", failedConnects: 0, downSince: now, lastUpdateAt: null,
    statusAsked: false, statusHoldUntil: 0,
    displayedStage: 0, risk: null, explanation: [], lines: [], nextSeq: 0, jacks: [],
    taar: null, ackedAlertIds: [], keenRaised: false, hangup: IDLE_GATE, end: null,
  };
}
