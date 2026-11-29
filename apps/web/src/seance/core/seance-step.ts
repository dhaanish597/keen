// `seanceStep`: the one reducer behind the séance page (seance-view design). Pure: time and ids are
// passed in. Everything a property checks (lines, hang-up gate, meter) lives in a core it calls.
import { hangupTick, pressHangup, restoreGate } from "./hangup-gate.ts";
import type { SeancePersist } from "./persist.ts";
import { endState, onServer } from "./seance-server.ts";
import type { SeanceEffect, SeanceEvent, SeanceState, StepOut } from "./seance-state.ts";
const STATUS_FAILS = 3;
const STATUS_DOWN_MS = 60_000;
const STATUS_RETRY_MS = 15_000;
const out = (state: SeanceState, effects: readonly SeanceEffect[] = []): StepOut => ({ state, effects });
const maxStage = (a: SeanceState["displayedStage"], b: SeanceState["displayedStage"]) => (a >= b ? a : b);
function onConn(s: SeanceState, e: Extract<SeanceEvent, { kind: "conn" }>, now: number): StepOut {
  if (e.state === "open") return out({ ...s, conn: "open", failedConnects: 0, downSince: null, statusAsked: false });
  if (e.code === 4003) return endState(s, "unpaired");
  if (e.code === 4010) return endState(s, "ended");
  const downSince = s.conn === "open" || s.downSince === null ? now : s.downSince;
  return out({ ...s, conn: "reconnecting", failedConnects: s.failedConnects + 1, downSince });
}
function onStatus(s: SeanceState, result: Extract<SeanceEvent, { kind: "status" }>["result"], now: number): StepOut {
  if (result === "ended") return endState(s, "ended");
  if (result === "unauthorized") return endState(s, "expired");
  return out({ ...s, statusAsked: result === "live", statusHoldUntil: now + STATUS_RETRY_MS });
}
function onHangup(s: SeanceState, now: number, newId: () => string): StepOut {
  const id = newId();
  const pressed = pressHangup(s.hangup, now, s.conn === "open", id);
  if (!pressed.send) return out(s);
  return out({ ...s, hangup: pressed.gate }, [{ kind: "send", message: { type: "hangup_request", id } }]);
}
function onBanner(s: SeanceState, alertId: string, newId: () => string): StepOut {
  const shown = s.taar?.alertId === alertId;
  if (!shown || s.ackedAlertIds.includes(alertId)) return out(s);
  const ackedAlertIds = [...s.ackedAlertIds, alertId].slice(-10);
  return out({ ...s, ackedAlertIds }, [{ kind: "send", message: { type: "ack", id: newId(), ref: alertId } }]);
}
function onRestored(s: SeanceState, p: SeancePersist | null): StepOut {
  if (p === null || p.sessionId !== s.sessionId) return out(s);
  const hangup = s.hangup.lastSentAt === null ? restoreGate(p.hangupLastSentAt) : s.hangup;
  const acked = [...new Set([...p.ackedAlertIds, ...s.ackedAlertIds])].slice(-10);
  return out({ ...s, displayedStage: maxStage(s.displayedStage, p.displayedStage), hangup, ackedAlertIds: acked });
}
function onTick(s: SeanceState, now: number): StepOut {
  const hangup = hangupTick(s.hangup, now);
  return out(hangup === s.hangup ? s : { ...s, hangup });
}
function dispatch(s: SeanceState, e: SeanceEvent, now: number, newId: () => string): StepOut {
  switch (e.kind) {
    case "server": return onServer(s, e.message, now);
    case "conn": return onConn(s, e, now);
    case "status": return onStatus(s, e.result, now);
    case "hangup_pressed": return onHangup(s, now, newId);
    case "banner_rendered": return onBanner(s, e.alertId, newId);
    case "tick": return onTick(s, now);
    case "restored": return onRestored(s, e.snapshot);
  }
}
const persistOf = (s: SeanceState): SeancePersist => ({
  sessionId: s.sessionId, displayedStage: s.displayedStage, hangupLastSentAt: s.hangup.lastSentAt, ackedAlertIds: [...s.ackedAlertIds],
});
function persistChanged(a: SeanceState, b: SeanceState): boolean {
  return a.displayedStage !== b.displayedStage || a.hangup.lastSentAt !== b.hangup.lastSentAt || a.ackedAlertIds.length !== b.ackedAlertIds.length;
}
// Ask the status route once per outage (R3.5): after 3 closes in a row or 60 s without an open socket.
function statusDue(s: SeanceState, now: number): boolean {
  if (s.end !== null || s.conn === "open" || s.statusAsked || now < s.statusHoldUntil) return false;
  return s.failedConnects >= STATUS_FAILS || (s.downSince !== null && now - s.downSince >= STATUS_DOWN_MS);
}
export function seanceStep(s: SeanceState, e: SeanceEvent, now: number, newId: () => string): StepOut {
  if (s.end !== null && e.kind !== "restored") return out(s);
  const step = dispatch(s, e, now, newId);
  const extra: SeanceEffect[] = [];
  if (step.state.end === null && persistChanged(s, step.state)) extra.push({ kind: "persist", snapshot: persistOf(step.state) });
  const due = statusDue(step.state, now);
  if (due) extra.push({ kind: "check_status" });
  return out(due ? { ...step.state, statusAsked: true } : step.state, [...step.effects, ...extra]);
}
