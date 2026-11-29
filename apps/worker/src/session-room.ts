import { randomId } from "./signing/ids.ts";
import { DurableObject } from "cloudflare:workers";
import { runEffects, type EffectPorts } from "./room/effects.ts";
import { roomStep } from "./room/core.ts";
import { SocketRegistry } from "./room/socket-registry.ts";
import type { GuardianSeed, RoomEvent, RoomMeta, RoomState, SocketRef, StepOut } from "./room/state.ts";
import { isWipePending, loadState, markWipePending, saveState } from "./room/storage.ts";
import { log } from "./log.ts";
import { createTelegramClient } from "./telegram/client.ts";
import { sendTaar } from "./telegram/send-taar.ts";
export type InitInput = Readonly<{ meta: RoomMeta; guardians: readonly GuardianSeed[] }>;
const MAX_RAW = 5000; // anything longer than 4 KB is "too large" however it is cut
const decoder = new TextDecoder();
// One room per live call: a station and its guardians connect here. All behaviour is the pure
// reducer in room/core.ts; this class loads state, runs a step, saves and performs the effects.
export class SessionRoom extends DurableObject<Env> {
  private readonly sockets: SocketRegistry;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sockets = new SocketRegistry(ctx);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  async init(input: InitInput): Promise<void> {
    await this.run({ kind: "init", meta: input.meta, guardians: input.guardians });
  }
  async addGuardian(guardian: GuardianSeed): Promise<void> {
    await this.run({ kind: "add_guardian", guardian });
  }
  async removeGuardian(gid: string): Promise<void> {
    await this.run({ kind: "remove_guardian", gid });
  }
  /** Ends the live session now: the same effects as the station's own end_session (privacy L10). */
  async end(): Promise<void> {
    await this.run({ kind: "end" });
  }
  async liveFor(gid: string): Promise<{ sessionId: string; expiresAt: number } | null> {
    const reply = (await this.run({ kind: "live_for", gid })).reply;
    return reply?.kind === "live_for" ? reply.value : null;
  }
  /** Read-only: true for the current session before it expires. Sets no alarm and changes nothing. */
  async isLive(sessionId: string): Promise<boolean> {
    const reply = (await this.run({ kind: "is_live", sessionId })).reply;
    return reply?.kind === "is_live" && reply.value;
  }
  async telegramHangup(input: { sessionId: string; gid: string; chatId: number }): Promise<"sent" | "offline" | "expired" | "ignored"> {
    const reply = (await this.run({ kind: "telegram_hangup", ...input })).reply;
    return reply?.kind === "hangup" ? reply.result : "expired";
  }
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const role = request.headers.get("x-keen-role");
    const sessionId = request.headers.get("x-keen-session");
    const gid = request.headers.get("x-keen-gid");
    const state = (await isWipePending(this.ctx.storage)) ? null : await loadState(this.ctx.storage);
    if (state === null || state.meta.sessionId !== sessionId) return new Response(null, { status: 410 });
    if ((role !== "station" && role !== "guardian") || (role === "guardian" && gid === null)) return new Response(null, { status: 401 });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    const id = randomId(12);
    server.serializeAttachment({ id, role, gid: role === "guardian" ? gid : null, sessionId: state.meta.sessionId });
    const socket = this.sockets.refOf(server) as SocketRef;
    await this.run({ kind: "connect", socket });
    return new Response(null, { status: 101, webSocket: client, headers: { "Sec-WebSocket-Protocol": "keen.v1" } });
  }
  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const socket = this.sockets.refOf(ws);
    if (socket === null) return;
    const raw = typeof data === "string" ? data.slice(0, MAX_RAW) : decoder.decode(data.slice(0, MAX_RAW));
    await this.run({ kind: "message", socket, raw });
  }
  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    await this.leave(ws);
    try {
      ws.close(code >= 1000 && code <= 4999 && ![1005, 1006, 1015].includes(code) ? code : 1000);
    } catch {
      // The socket is already closed, which is the state we wanted.
    }
  }
  override async webSocketError(ws: WebSocket): Promise<void> {
    log({ event: "socket_failed" }); // no payload: it could hold caller text
    await this.leave(ws);
  }
  override async alarm(): Promise<void> {
    await this.run({ kind: "alarm" });
  }
  private async leave(ws: WebSocket): Promise<void> {
    const socket = this.sockets.refOf(ws);
    if (socket === null) return;
    this.sockets.forget(socket.id);
    await this.run({ kind: "disconnect", socket }, ws);
  }
  /** load, step, then perform the effects; Telegram outcomes re-enter as their own steps. */
  private async run(event: RoomEvent, closing?: WebSocket): Promise<StepOut> {
    // A pending wipe means the room is ended: the reducer sees no session (M3).
    const wipePending = await isWipePending(this.ctx.storage);
    const prev = wipePending ? null : await loadState(this.ctx.storage);
    const out = roomStep(prev, event, { now: Date.now(), newId: () => randomId(12), sockets: this.sockets.refs(closing), wipePending });
    const outcomes = await runEffects(out.effects, this.portsFor(prev, out.state));
    for (const o of outcomes) await this.run({ kind: "telegram_result", ...o });
    return out;
  }
  private portsFor(prev: RoomState, next: RoomState): EffectPorts {
    const storage = this.ctx.storage;
    const meta = next?.meta ?? prev?.meta ?? null;
    return {
      send: (to, message) => this.sockets.send(to, message),
      close: (to, code) => this.sockets.close(to, code),
      stats: (id, stats) => this.sockets.setStats(id, stats),
      markWipe: () => markWipePending(storage),
      deleteAlarm: () => storage.deleteAlarm(),
      setAlarm: (at) => storage.setAlarm(at),
      deleteAll: () => storage.deleteAll(),
      save: (force) => saveState(storage, prev, next, force),
      telegram: async (job) => meta !== null && (await sendTaar(createTelegramClient({ token: this.env.TELEGRAM_BOT_TOKEN }), this.env.LINK_HMAC_KEY, meta, job)),
      now: () => Date.now(),
      log: (event) => log({ event }),
    };
  }
}
