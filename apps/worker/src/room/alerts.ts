// The alert gate (R10): at most one alert per guardian per 60 s, with a trailing alert at the
// window end for a higher stage or one unconfirmed resend per stage. All timing lives in
// `RoomGuardian`, so reconnects and hibernation do not reset it (R10.4, P17).
import { alertLabelKey, type AlertStage, type ClientMessage } from "@keen/engine/switchboard";
import {
  ALERT_WINDOW_MS, hasSocket, isReachable,
  type Effect, type RoomGuardian, type Session, type StepEnv,
} from "./state.ts";
export type Handled = Readonly<{ session: Session; effects: readonly Effect[] }>;
// An alert names the real stage, 0 to 5 (L1); -1 means "no alert yet". The station sends the verdict's stage when the taar
// fires, so the room neither clamps nor looks at its own copy of the verdict.
const asStage = (n: number): AlertStage => (n >= 5 ? 5 : n <= 0 ? 0 : (n as AlertStage));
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
function deliver(g: RoomGuardian, stage: AlertStage, alertId: string, env: StepEnv): Effect[] {
  const effects: Effect[] = [];
  if (hasSocket(env.sockets, g.gid)) {
    effects.push({ kind: "send", to: { gid: g.gid }, message: { type: "alert", alertId, stage, labelKey: alertLabelKey(stage) } });
  }
  if (g.chatId !== null) effects.push({ kind: "telegram_taar", gid: g.gid, chatId: g.chatId, alertId, stage, lang: g.lang });
  return effects;
}
/** One alert to one guardian on every reachable channel. A send uses up the window. */
function sendAlert(g: RoomGuardian, stage: AlertStage, env: StepEnv): { guardian: RoomGuardian; effects: Effect[] } {
  const alertId = env.newId();
  const isResend = stage === g.lastAlertStage;
  const guardian: RoomGuardian = {
    ...g, lastAlertAt: env.now, lastAlertStage: stage, lastAlertId: alertId, lastConfirmed: false,
    pendingStage: stage, resentStage: isResend ? stage : g.resentStage,
  };
  return { guardian, effects: deliver(g, stage, alertId, env) };
}
function replaceGuardian(session: Session, next: RoomGuardian): Session {
  return { ...session, guardians: session.guardians.map((g) => (g.gid === next.gid ? next : g)) };
}
function crossOne(g: RoomGuardian, stage: number, highest: number, env: StepEnv): { guardian: RoomGuardian; effects: Effect[] } {
  if (!isReachable(g, env.sockets)) return { guardian: g, effects: [] };
  const open = g.lastAlertAt === null || env.now - g.lastAlertAt >= ALERT_WINDOW_MS;
  if (open) {
    return sendAlert(g, asStage(Math.max(stage, highest)), env);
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
    const out = crossOne(g, stage, highest, env);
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
    const out = sendAlert(g, asStage(Math.max(g.pendingStage, g.lastAlertStage)), env);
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
