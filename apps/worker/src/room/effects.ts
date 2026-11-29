// Runs the reducer's effects through ports. The order is fixed (R10.6, R15.1): socket sends and
// closes first, then the wipe (alarm deleted before `deleteAll`), then the save of the new state,
// then the alarm, then Telegram requests in parallel. Telegram outcomes are returned, so the caller
// can feed them back to the reducer as `telegram_result` events.
import type { ServerMessage } from "@keen/engine/switchboard";
import type { LogEvent } from "../log.ts";
import type { CloseTarget, Effect, SendTarget, SocketStats } from "./state.ts";
export type TaarEffect = Extract<Effect, { kind: "telegram_taar" }>;
export type EffectPorts = Readonly<{
  send: (to: SendTarget, message: ServerMessage) => void;
  close: (to: CloseTarget, code: number) => void;
  stats: (socketId: string, stats: SocketStats) => void;
  markWipe: () => Promise<void>;
  deleteAlarm: () => Promise<void>;
  setAlarm: (at: number) => Promise<void>;
  deleteAll: () => Promise<void>;
  save: (force: boolean) => Promise<void>;
  telegram: (effect: TaarEffect) => Promise<boolean>;
  now: () => number;
  log: (event: LogEvent["event"]) => void;
}>;
export type TelegramOutcome = Readonly<{ gid: string; alertId: string; ok: boolean }>;
const RETRY_DELETE_MS = 60_000;
function runSockets(effects: readonly Effect[], ports: EffectPorts): void {
  for (const e of effects) {
    if (e.kind === "send") ports.send(e.to, e.message);
    else if (e.kind === "close") ports.close(e.to, e.code);
    else if (e.kind === "socket_stats") ports.stats(e.socket, e.stats);
  }
}
/** Marker first, so a failed delete cannot bring the ended session back (M3). Returns true when the delete failed. */
async function wipe(ports: EffectPorts): Promise<boolean> {
  try {
    await ports.markWipe();
  } catch {
    ports.log("room_mark_failed"); // the delete below is still tried
  }
  await ports.deleteAlarm();
  try {
    await ports.deleteAll();
    return false;
  } catch {
    ports.log("room_delete_failed");
    await ports.setAlarm(ports.now() + RETRY_DELETE_MS);
    return true;
  }
}
async function sendTaars(effects: readonly Effect[], ports: EffectPorts): Promise<TelegramOutcome[]> {
  const taars = effects.filter((e): e is TaarEffect => e.kind === "telegram_taar");
  return Promise.all(taars.map(async (e) => {
    const ok = await ports.telegram(e).catch(() => false);
    return { gid: e.gid, alertId: e.alertId, ok };
  }));
}
export async function runEffects(effects: readonly Effect[], ports: EffectPorts): Promise<TelegramOutcome[]> {
  runSockets(effects, ports);
  const failed = effects.some((e) => e.kind === "delete_all") && (await wipe(ports));
  await ports.save(failed);
  const alarm = effects.filter((e) => e.kind === "set_alarm").at(-1);
  if (alarm?.kind === "set_alarm") await (alarm.at === null ? ports.deleteAlarm() : ports.setAlarm(alarm.at));
  return sendTaars(effects, ports);
}
