// Builders shared by the séance reducer tests.
import type { RoomVerdict, ServerMessage } from "@keen/engine/switchboard";
import { initialSeanceState, type SeanceEffect, type SeanceEvent, type SeanceState } from "./seance-state.ts";
import { seanceStep } from "./seance-step.ts";
export const SID = "abcdefghijklmnop";
export const SELF = "selfguardian";
export const OTHER = "otherguardia";
export const TG = "telegramguar";
export const T0 = 1_800_000_000_000;
export const verdict = (stage: 0 | 1 | 2 | 3 | 4 | 5, risk = 10, keen = stage === 5): RoomVerdict => ({
  stage, risk, cutIn: stage >= 3, keen, explanation: ["explain.none"], signalTypes: [],
});
export const snapshot = (over: Partial<Extract<ServerMessage, { type: "snapshot" }>> = {}): ServerMessage => ({
  type: "snapshot", verdict: null, notified: false, utterances: [],
  guardians: [
    { gid: TG, channel: "telegram", reachable: true },
    { gid: SELF, channel: "seance", reachable: true },
    { gid: OTHER, channel: "seance", reachable: false },
  ],
  seance: { nickname: "Amma", mode: "live", gid: SELF, expiresAt: T0 + 3_600_000 },
  ...over,
});
export const utter = (id: string, t: number, text: string): ServerMessage => ({ type: "utterance", id, t, text });
export const verdictMsg = (stage: 0 | 1 | 2 | 3 | 4 | 5, risk = 10, keen = stage === 5): ServerMessage =>
  ({ type: "verdict", id: `v${stage}${risk}`, at: 1, verdict: verdict(stage, risk, keen) });
export const alertMsg = (alertId: string, stage: 0 | 1 | 2 | 3 | 4 | 5): ServerMessage =>
  ({ type: "alert", alertId, stage, labelKey: stage === 0 ? "taar.label.risk" : `stage.${stage}.plain` });
export class Driver {
  state: SeanceState;
  now: number;
  effects: SeanceEffect[] = [];
  history: SeanceState[] = [];
  private n = 0;
  constructor(now = T0, sessionId = SID) {
    this.now = now;
    this.state = initialSeanceState(sessionId, now);
  }
  send(event: SeanceEvent, dt = 0): readonly SeanceEffect[] {
    this.now += dt;
    const out = seanceStep(this.state, event, this.now, () => `id${this.n++}`);
    this.state = out.state;
    this.effects.push(...out.effects);
    this.history.push(out.state);
    return out.effects;
  }
  server(message: ServerMessage, dt = 0): readonly SeanceEffect[] { return this.send({ kind: "server", message }, dt); }
  open(dt = 0): readonly SeanceEffect[] { return this.send({ kind: "conn", state: "open" }, dt); }
  drop(code?: number, dt = 0): readonly SeanceEffect[] { return this.send({ kind: "conn", state: "closed", ...(code === undefined ? {} : { code }) }, dt); }
}
export const kinds = (effects: readonly SeanceEffect[]): string[] => effects.map((e) => e.kind);
