// Builders for room reducer tests. A tiny harness plays events against `roomStep` and keeps
// the sockets list the Durable Object class would provide.
import type { ClientMessage } from "@keen/engine/switchboard";
import { roomStep } from "../../../src/room/core.ts";
import {
  EMPTY_STATS, type Effect, type GuardianSeed, type Reply, type RoomEvent, type RoomMeta, type RoomState,
  type SocketRef,
} from "../../../src/room/state.ts";
export const T0 = 1_700_000_000_000;
export const SID = "sess-aaaaaaaaaaa";
export const ST = "station-aaaaaaaa";
export const META: RoomMeta = {
  sessionId: SID, stationId: ST, nickname: "Amma", mode: "live", lang: "en",
  origin: "https://keen.example", createdAt: T0, expiresAt: T0 + 3_600_000,
};
export const tg = (n: number): GuardianSeed => ({ gid: `tg${String(n).padStart(10, "0")}`, kind: "telegram", chatId: 1000 + n, lang: "en" });
export const se = (n: number): GuardianSeed => ({ gid: `se${String(n).padStart(10, "0")}`, kind: "seance", chatId: null, lang: "en" });
export const sock = (id: string, role: "station" | "guardian", gid: string | null = null, sessionId = SID): SocketRef =>
  ({ id, role, gid, sessionId, stats: EMPTY_STATS });
export const json = (m: unknown): string => JSON.stringify(m);
export class Harness {
  state: RoomState = null;
  sockets: SocketRef[] = [];
  now = T0;
  effects: Effect[] = [];
  last: readonly Effect[] = [];
  reply: Reply | undefined;
  alarmAt: number | null = null;
  /** The `wipe_pending` marker the class keeps in storage. `deleteFails` makes that many `delete_all` effects fail. */
  wipePending = false;
  deleteFails = 0;
  /** When set, a failed delete also failed to write the marker: the old session stays in storage, live to the next alarm. */
  markFails = false;
  alertLog: { gid: string; alertId: string; stage: number; at: number }[] = [];
  private n = 0;
  readonly meta: RoomMeta;
  constructor(meta: RoomMeta = META) {
    this.meta = meta;
  }
  step(event: RoomEvent): readonly Effect[] {
    // The class hands the reducer no session while the marker exists (it is an ended room).
    const prev = this.wipePending ? null : this.state;
    const out = roomStep(prev, event, {
      now: this.now, newId: () => `id${String(this.n++).padStart(8, "0")}`, sockets: this.sockets, wipePending: this.wipePending,
    });
    const before = this.state;
    const retained = this.applyWipe(out);
    // The class persists JSON, so every step goes through a serialisation round trip.
    this.state = retained ? before : out.state === null ? null : (JSON.parse(JSON.stringify(out.state)) as RoomState);
    this.last = out.effects;
    this.reply = out.reply;
    this.effects.push(...out.effects);
    for (const e of out.effects) {
      if (e.kind === "set_alarm") this.alarmAt = e.at;
      // One alert is one alertId, however many channels carry it.
      const entry = e.kind === "telegram_taar" ? { gid: e.gid, alertId: e.alertId, stage: e.stage }
        : e.kind === "send" && e.message.type === "alert" && typeof e.to === "object" && "gid" in e.to
          ? { gid: e.to.gid, alertId: e.message.alertId, stage: e.message.stage } : null;
      if (entry !== null && !this.alertLog.some((a) => a.alertId === entry.alertId)) this.alertLog.push({ ...entry, at: this.now });
    }
    for (const e of out.effects) if (e.kind === "socket_stats") this.sockets = this.sockets.map((s) => (s.id === e.socket ? { ...s, stats: e.stats } : s));
    return out.effects;
  }
  /** What the class does with `delete_all`: a failed delete keeps the marker and re-arms 60 s later. */
  private applyWipe(out: { state: RoomState; effects: readonly Effect[] }): boolean {
    if (!out.effects.some((e) => e.kind === "delete_all")) return false;
    if (this.deleteFails > 0) {
      this.deleteFails -= 1;
      this.wipePending = out.state === null && !this.markFails; // a new session's save overwrites the data and clears the marker
      this.alarmAt = this.now + 60_000;
      return out.state === null && this.markFails; // no marker and no delete: the old session is still in storage
    }
    this.wipePending = false;
    this.alarmAt = null;
    return false;
  }
  init(guardians: readonly GuardianSeed[], meta: Partial<RoomMeta> = {}): readonly Effect[] {
    return this.step({ kind: "init", meta: { ...this.meta, ...meta }, guardians });
  }
  connect(socket: SocketRef): readonly Effect[] {
    this.sockets = [...this.sockets, socket];
    return this.step({ kind: "connect", socket });
  }
  disconnect(id: string): readonly Effect[] {
    const socket = this.sockets.find((s) => s.id === id) as SocketRef;
    this.sockets = this.sockets.filter((s) => s.id !== id);
    return this.step({ kind: "disconnect", socket });
  }
  send(id: string, message: ClientMessage | Record<string, unknown> | string): readonly Effect[] {
    const socket = this.sockets.find((s) => s.id === id) as SocketRef;
    return this.step({ kind: "message", socket, raw: typeof message === "string" ? message : json(message) });
  }
  at(ms: number): this { this.now = T0 + ms; return this; }
  alert(stage: 0 | 1 | 2 | 3 | 4 | 5 = 3, id = "al"): readonly Effect[] {
    return this.send("st1", { type: "alert", id: `${id}${this.n}`, event: stage === 5 ? "keen" : "taar", stage });
  }
  alarm(): readonly Effect[] { return this.step({ kind: "alarm" }); }
  alertsFor(gid: string): { gid: string; alertId: string; stage: number; at: number }[] {
    return this.alertLog.filter((a) => a.gid === gid);
  }
}
export const sends = (effects: readonly Effect[], to: unknown): unknown[] =>
  effects.flatMap((e) => (e.kind === "send" && JSON.stringify(e.to) === JSON.stringify(to) ? [e.message] : []));
export const closes = (effects: readonly Effect[]): { to: unknown; code: number }[] =>
  effects.flatMap((e) => (e.kind === "close" ? [{ to: e.to, code: e.code }] : []));
export const utter = (id: string, text: string, t = 0): ClientMessage => ({ type: "utterance", id, t, text });
export const verdictOf = (stage: 0 | 1 | 2 | 3 | 4 | 5, risk = 10) => ({
  stage, risk, cutIn: stage >= 3, keen: stage === 5, explanation: ["explain.none" as const], signalTypes: [] as never[],
});
