// Builders for room reducer tests. A tiny harness plays events against `roomStep` and keeps
// the sockets list the Durable Object class would provide.
import type { ClientMessage } from "@keen/engine/switchboard";
import { roomStep } from "../../../src/room/core.ts";
import {
  EMPTY_STATS, type Effect, type GuardianSeed, type Reply, type RoomEvent, type RoomMeta, type RoomState,
  type SocketRef,
} from "../../../src/room/state.ts";
export const T0 = 1_700_000_000_000;
export const SID = "sess-aaaaaaaaaaaa";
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
  private n = 0;
  readonly meta: RoomMeta;
  constructor(meta: RoomMeta = META) {
    this.meta = meta;
  }
  step(event: RoomEvent): readonly Effect[] {
    const out = roomStep(this.state, event, { now: this.now, newId: () => `id${String(this.n++).padStart(8, "0")}`, sockets: this.sockets });
    // The class persists JSON, so every step goes through a serialisation round trip.
    this.state = out.state === null ? null : (JSON.parse(JSON.stringify(out.state)) as RoomState);
    this.last = out.effects;
    this.reply = out.reply;
    this.effects.push(...out.effects);
    for (const e of out.effects) if (e.kind === "socket_stats") this.sockets = this.sockets.map((s) => (s.id === e.socket ? { ...s, stats: e.stats } : s));
    return out.effects;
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
}
export const sends = (effects: readonly Effect[], to: unknown): unknown[] =>
  effects.flatMap((e) => (e.kind === "send" && JSON.stringify(e.to) === JSON.stringify(to) ? [e.message] : []));
export const closes = (effects: readonly Effect[]): { to: unknown; code: number }[] =>
  effects.flatMap((e) => (e.kind === "close" ? [{ to: e.to, code: e.code }] : []));
export const utter = (id: string, text: string, t = 0): ClientMessage => ({ type: "utterance", id, t, text });
export const verdictOf = (stage: 0 | 1 | 2 | 3 | 4 | 5, risk = 10) => ({
  stage, risk, cutIn: stage >= 3, keen: stage === 5, explanation: ["explain.none" as const], signalTypes: [] as never[],
});
