// The one gate behind both Hang up now buttons (seance-view R7.2 to R7.4, D56). Pure: the caller
// passes the time and whether the socket is open. `lastSentAt` is stored, so a reload keeps it.
export const HANGUP_COOLDOWN_MS = 10_000;
export const HANGUP_ACK_WAIT_MS = 10_000;
export type HangupStatus = "idle" | "sent" | "seen" | "unconfirmed";
export type HangupGate = Readonly<{ lastSentAt: number | null; ref: string | null; status: HangupStatus }>;
export const IDLE_GATE: HangupGate = { lastSentAt: null, ref: null, status: "idle" };
export type HangupAvailability = "ready" | "offline" | "wait";
/** After a reload only the cooldown survives; the status of an earlier request is not known. */
export function restoreGate(lastSentAt: number | null): HangupGate {
  return lastSentAt === null ? IDLE_GATE : { lastSentAt, ref: null, status: "idle" };
}
function inCooldown(gate: HangupGate, now: number): boolean {
  return gate.lastSentAt !== null && now - gate.lastSentAt < HANGUP_COOLDOWN_MS;
}
export function hangupAvailability(gate: HangupGate, now: number, open: boolean): HangupAvailability {
  if (!open) return "offline";
  return inCooldown(gate, now) ? "wait" : "ready";
}
/** `send` is true only when a request must go out now. A closed socket never records a send. */
export function pressHangup(gate: HangupGate, now: number, open: boolean, id: string): Readonly<{ gate: HangupGate; send: boolean }> {
  if (hangupAvailability(gate, now, open) !== "ready") return { gate, send: false };
  return { gate: { lastSentAt: now, ref: id, status: "sent" }, send: true };
}
export function hangupAck(gate: HangupGate, ref: string): HangupGate {
  const waiting = gate.status === "sent" || gate.status === "unconfirmed";
  return waiting && gate.ref === ref ? { ...gate, status: "seen" } : gate;
}
export function hangupTick(gate: HangupGate, now: number): HangupGate {
  const late = gate.lastSentAt !== null && now - gate.lastSentAt >= HANGUP_ACK_WAIT_MS;
  return gate.status === "sent" && late ? { ...gate, status: "unconfirmed" } : gate;
}
