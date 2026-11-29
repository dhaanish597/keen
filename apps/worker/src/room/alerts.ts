// The alert gate (R10): at most one alert per guardian per 60 s, with a trailing alert at the
// window end for a higher stage or one unconfirmed resend per stage. All timing lives in
// `RoomGuardian`, so reconnects and hibernation do not reset it (R10.4, P17).
import type { ClientMessage } from "@keen/engine/switchboard";
import {
  ALERT_WINDOW_MS, hasSocket, isReachable,
  type Effect, type RoomGuardian, type Session, type StepEnv,
} from "./state.ts";
export type Handled = Readonly<{ session: Session; effects: readonly Effect[] }>;
type Stage = 3 | 4 | 5;
const asStage = (n: number): Stage => (n >= 5 ? 5 : n <= 3 ? 3 : 4);
/** True when the guardian owes a trailing alert once its window ends. */
function owesTrailing(g: RoomGuardian): boolean {
  if (g.lastAlertAt === null) return false;
  return g.pendingStage > g.lastAlertStage || (!g.lastConfirmed && g.resentStage < g.lastAlertStage);
}
/** The time the room next needs to wake: the earliest trailing alert or the session expiry. */
export function nextAlarmAt(session: Session): number {
  const due = session.guardians.flatMap((g) => (owesTrailing(g) && g.lastAlertAt !== null ? [g.lastAlertAt + ALERT_WINDOW_MS] : []));
  return Math.min(session.meta.expiresAt, ...due);
}
/**
 * The stage a Telegram taar names. The station clamps a risk-only taar up to stage 3, so when the
 * verdict is still at stage 1 or 2 the room names that stage and its own plain label (L1). From
 * stage 3 up the crossing stage is used, which keeps the keen a stage 5 alert.
 */
function shownStage(session: Session, stage: Stage): 1 | 2 | 3 | 4 | 5 {
  const real = session.verdict?.stage ?? 0;
  return real === 1 || real === 2 ? real : stage;
}
function deliver(g: RoomGuardian, stage: Stage, shown: 1 | 2 | 3 | 4 | 5, alertId: string, env: StepEnv): Effect[] {
  const effects: Effect[] = [];
  if (hasSocket(env.sockets, g.gid)) {
    const labelKey = `stage.${stage}.plain` as const;
    effects.push({ kind: "send", to: { gid: g.gid }, message: { type: "alert", alertId, stage, labelKey } });
  }
  if (g.chatId !== null) effects.push({ kind: "telegram_taar", gid: g.gid, chatId: g.chatId, alertId, stage: shown, lang: g.lang });
  return effects;
}
/** One alert to one guardian on every reachable channel. A send uses up the window. */
function sendAlert(g: RoomGuardian, stage: Stage, shown: 1 | 2 | 3 | 4 | 5, env: StepEnv): { guardian: RoomGuardian; effects: Effect[] } {
  const alertId = env.newId();
  const isResend = stage === g.lastAlertStage;
  const guardian: RoomGuardian = {
    ...g, lastAlertAt: env.now, lastAlertStage: stage, lastAlertId: alertId, lastConfirmed: false,
    pendingStage: stage, resentStage: isResend ? stage : g.resentStage,
  };
  return { guardian, effects: deliver(g, stage, shown, alertId, env) };
}
function replaceGuardian(session: Session, next: RoomGuardian): Session {
  return { ...session, guardians: session.guardians.map((g) => (g.gid === next.gid ? next : g)) };
}
function crossOne(session: Session, g: RoomGuardian, stage: number, highest: number, env: StepEnv): { guardian: RoomGuardian; effects: Effect[] } {
  if (!isReachable(g, env.sockets)) return { guardian: g, effects: [] };
  const open = g.lastAlertAt === null || env.now - g.lastAlertAt >= ALERT_WINDOW_MS;
  if (open) {
    const sent = asStage(Math.max(stage, highest));
    return sendAlert(g, sent, shownStage(session, sent), env);
  }
  return { guardian: { ...g, pendingStage: Math.max(g.pendingStage, stage) }, effects: [] };
}
/** A crossing at `stage`, for every guardian or for `only` (a late join or a mid-call pairing, R10.5). */
export function crossing(session: Session, stage: number, env: StepEnv, only?: string): Handled {
  const highest = Math.max(session.highestCrossedStage, stage);
  let next: Session = { ...session, highestCrossedStage: highest };
  const effects: Effect[] = [];
  for (const g of session.guardians) {
    if (only !== undefined && g.gid !== only) continue;
    const out = crossOne(session, g, stage, highest, env);
    next = replaceGuardian(next, out.guardian);
    effects.push(...out.effects);
  }
  return { session: next, effects };
}
/** Runs at the alarm: trailing alerts for guardians whose window has ended. */
export function windowEnd(session: Session, env: StepEnv): Handled {
  let next = session;
  const effects: Effect[] = [];
  for (const g of session.guardians) {
    const ended = g.lastAlertAt !== null && env.now - g.lastAlertAt >= ALERT_WINDOW_MS;
    if (!ended || !owesTrailing(g)) continue;
    if (!isReachable(g, env.sockets)) {
      // Nobody to tell. A later connect counts as a crossing (R10.5), so stop waking up for this one.
      next = replaceGuardian(next, { ...g, pendingStage: g.lastAlertStage, resentStage: g.lastAlertStage });
      continue;
    }
    const sent = asStage(Math.max(g.pendingStage, g.lastAlertStage));
    const out = sendAlert(g, sent, shownStage(session, sent), env);
    next = replaceGuardian(next, out.guardian);
    effects.push(...out.effects);
  }
  return { session: next, effects };
}
export function onAlertMessage(session: Session, m: Extract<ClientMessage, { type: "alert" }>, env: StepEnv): Handled {
  return crossing(session, m.stage, env);
}
/** An alert becomes confirmed the first time Telegram answers ok or the séance acks it (R14.1). */
export function confirm(session: Session, gid: string, alertId: string, via: "telegram" | "seance", env: StepEnv): Handled {
  const g = session.guardians.find((x) => x.gid === gid);
  if (g === undefined || g.lastAlertId !== alertId || g.lastConfirmed) return { session, effects: [] };
  const next = replaceGuardian({ ...session, notified: true }, { ...g, lastConfirmed: true });
  const message = { type: "guardian_notified" as const, alertId, via, at: env.now };
  return { session: next, effects: [{ kind: "send", to: "station", message }] };
}
