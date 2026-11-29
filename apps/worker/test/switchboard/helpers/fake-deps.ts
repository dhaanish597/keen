// Fake ports for route tests: a real migrated sqlite D1, the in-memory counter store, a recording
// Telegram client and rooms that run the real `roomStep` reducer in memory.
import { Hono } from "hono";
import { createMemoryCounterStore } from "../../../src/limits/memory-counter-store.ts";
import { roomStep } from "../../../src/room/core.ts";
import type { GuardianSeed, RoomMeta, RoomState, SocketRef } from "../../../src/room/state.ts";
import type { AppEnv } from "../../../src/app.ts";
import type { Deps, HangupResult, RoomClient } from "../../../src/stations/deps.ts";
import { createStationRepo } from "../../../src/stations/repo.ts";
import type { InlineKeyboard, TelegramClient } from "../../../src/telegram/client.ts";
import { migratedD1 } from "./sqlite-d1.ts";
export const KEY = "route-test-key-000000000000000000";
export const SECRET = "webhook-test-secret-00000000000";
export type SentMessage = Readonly<{ chatId: number; text: string; markup?: InlineKeyboard }>;
export class FakeRooms implements RoomClient {
  states = new Map<string, RoomState>();
  calls: string[] = [];
  upgrades: { room: string; url: string; headers: Record<string, string> }[] = [];
  /** Rooms where a station socket is open, so Hang up now can reach it. */
  onlineStations = new Set<string>();
  private n = 0;
  private step(room: string, event: Parameters<typeof roomStep>[1], now: number, sockets: readonly SocketRef[] = []) {
    const state = this.states.get(room) ?? null;
    if (state !== null && this.onlineStations.has(room)) {
      sockets = [{ id: "station-socket", role: "station", gid: null, sessionId: state.meta.sessionId, stats: { invalid: 0, windowStart: 0, count: 0 } }, ...sockets];
    }
    const out = roomStep(this.states.get(room) ?? null, event, { now, newId: () => `fake${this.n++}`, sockets });
    this.states.set(room, out.state);
    return out;
  }
  clock = (): number => 0;
  async init(room: string, input: { meta: RoomMeta; guardians: readonly GuardianSeed[] }): Promise<void> {
    this.calls.push(`init:${room}`);
    this.step(room, { kind: "init", meta: input.meta, guardians: input.guardians }, this.clock());
  }
  async addGuardian(room: string, guardian: GuardianSeed): Promise<void> {
    this.calls.push(`add:${room}:${guardian.gid}`);
    this.step(room, { kind: "add_guardian", guardian }, this.clock());
  }
  async removeGuardian(room: string, gid: string): Promise<void> {
    this.calls.push(`remove:${room}:${gid}`);
    this.step(room, { kind: "remove_guardian", gid }, this.clock());
  }
  async end(room: string): Promise<void> {
    this.calls.push(`end:${room}`);
    this.step(room, { kind: "end" }, this.clock());
  }
  async liveFor(room: string, gid: string) {
    const out = this.step(room, { kind: "live_for", gid }, this.clock());
    return out.reply?.kind === "live_for" ? out.reply.value : null;
  }
  async isLive(room: string, sessionId: string): Promise<boolean> {
    const out = this.step(room, { kind: "is_live", sessionId }, this.clock());
    return out.reply?.kind === "is_live" && out.reply.value;
  }
  async telegramHangup(room: string, input: { sessionId: string; gid: string; chatId: number }): Promise<HangupResult> {
    this.calls.push(`hangup:${room}:${input.gid}`);
    const out = this.step(room, { kind: "telegram_hangup", ...input }, this.clock());
    return out.reply?.kind === "hangup" ? out.reply.result : "expired";
  }
  /** Mirrors the Durable Object's fetch: 410 when the room holds no matching session, else accepts. */
  async connect(room: string, request: Request): Promise<Response> {
    this.upgrades.push({ room, url: request.url, headers: Object.fromEntries(request.headers) });
    const state = this.states.get(room) ?? null;
    if (state === null || state.meta.sessionId !== request.headers.get("x-keen-session")) return new Response(null, { status: 410 });
    const protocols = request.headers.get("sec-websocket-protocol") ?? "";
    const echo: Record<string, string> = protocols.split(",").map((p) => p.trim()).includes("keen.v1") ? { "sec-websocket-protocol": "keen.v1" } : {};
    return new Response(null, { status: 200, headers: { "x-room": room, ...echo } });
  }
}
export type Fixture = Readonly<{ deps: Deps; app: Hono<AppEnv>; rooms: FakeRooms; sent: SentMessage[]; clock: { now: number }; raw: Awaited<ReturnType<typeof migratedD1>>["raw"] }>;
export async function makeFixture(
  mount: (app: Hono<AppEnv>, deps: () => Deps) => void,
  telegramOk = true,
  tweak: (deps: Deps) => Deps = (deps) => deps,
): Promise<Fixture> {
  const fake = await migratedD1();
  const sent: SentMessage[] = [];
  const clock = { now: 1_800_000_000_000 };
  const rooms = new FakeRooms();
  rooms.clock = () => clock.now;
  const telegram: TelegramClient = {
    async sendMessage(chatId, text, markup) { sent.push({ chatId, text, ...(markup ? { markup } : {}) }); return { ok: telegramOk }; },
  };
  const base: Deps = {
    repo: createStationRepo(fake.db), counters: createMemoryCounterStore(), telegram, rooms, key: KEY,
    webhookSecret: SECRET, now: () => clock.now,
  };
  const deps = tweak(base);
  const app = new Hono<AppEnv>();
  mount(app, () => deps);
  return { deps, app, rooms, sent, clock, raw: fake.raw };
}
export const ENV = { APP_VERSION: "t" } as unknown as Env;
export function post(app: Hono<AppEnv>, path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return Promise.resolve(app.request(path, {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body),
  }, ENV));
}
export function call(app: Hono<AppEnv>, method: string, path: string, headers: Record<string, string> = {}): Promise<Response> {
  return Promise.resolve(app.request(path, { method, headers }, ENV));
}
