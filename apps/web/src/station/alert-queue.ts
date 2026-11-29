// The alerts the station has sent and that no guardian has been told about yet (bugfix-station-room-sync,
// M1). The room never acknowledges a station alert, and its own `alertId` is not the station's, so the
// station cannot match a `guardian_notified` to one alert. It uses three facts instead: an alert that never
// left the device is sent at the next open; a notification (or a snapshot that says one happened) retires
// the alerts the room already has; and an alert that is still unconfirmed is sent again at most once per
// window. The room's own trailing alert (R10.4) covers a lost frame after that.
import type { ClientMessage } from "@keen/engine/switchboard";
/** The room's alert window (guardian-switchboard R10): one alert per guardian per 60 s. */
export const ALERT_RESEND_MS = 60_000;
export type PendingAlert = Readonly<{ message: ClientMessage; sentAt: number; delivered: boolean }>;
export type AlertQueue = ReadonlyMap<string, PendingAlert>;
export const EMPTY_ALERTS: AlertQueue = new Map();
export const addAlert = (queue: AlertQueue, id: string, message: ClientMessage, sentAt: number, delivered: boolean): AlertQueue =>
  new Map(queue).set(id, { message, sentAt, delivered });
export function removeAlert(queue: AlertQueue, id: string): AlertQueue {
  const next = new Map(queue);
  next.delete(id);
  return next;
}
/** A guardian was told: the alerts the room already holds are done. One that never left the device is not. */
export function retireDelivered(queue: AlertQueue): AlertQueue {
  return new Map([...queue].filter(([, alert]) => !alert.delivered));
}
/** The alerts to send at a reopen: those never sent, and unconfirmed ones whose last send is a window old. */
export function dueAlerts(queue: AlertQueue, now: number): readonly (readonly [string, PendingAlert])[] {
  return [...queue].filter(([, alert]) => !alert.delivered || now - alert.sentAt >= ALERT_RESEND_MS);
}
