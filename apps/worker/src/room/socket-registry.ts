// Maps hibernatable WebSockets to reducer `SocketRef`s and back. Identity lives in each socket's
// attachment, so it survives hibernation; rate-limit counters live in memory and reset on a wake,
// which only happens after a quiet spell.
import type { ServerMessage } from "@keen/engine/switchboard";
import { ServerMessageSchema } from "@keen/engine/switchboard";
import { log } from "../log.ts";
import { EMPTY_STATS, type CloseTarget, type Role, type SendTarget, type SocketRef, type SocketStats } from "./state.ts";
export type Attachment = Readonly<{ id: string; role: Role; gid: string | null; sessionId: string }>;
export class SocketRegistry {
  private readonly stats = new Map<string, SocketStats>();
  private readonly ctx: DurableObjectState;
  constructor(ctx: DurableObjectState) {
    this.ctx = ctx;
  }
  refOf(ws: WebSocket): SocketRef | null {
    const a = ws.deserializeAttachment() as Attachment | null;
    return a === null ? null : { ...a, stats: this.stats.get(a.id) ?? EMPTY_STATS };
  }
  /** Every open socket, optionally leaving out one that is closing. */
  refs(except?: WebSocket): SocketRef[] {
    return this.ctx.getWebSockets().filter((ws) => ws !== except).flatMap((ws) => this.refOf(ws) ?? []);
  }
  setStats(id: string, stats: SocketStats): void {
    this.stats.set(id, stats);
  }
  forget(id: string): void {
    this.stats.delete(id);
  }
  private match(ws: WebSocket, to: SendTarget | CloseTarget): boolean {
    const ref = this.refOf(ws);
    if (ref === null) return false;
    if (to === "all") return true;
    if (to === "station") return ref.role === "station";
    return "gid" in to ? ref.role === "guardian" && ref.gid === to.gid : ref.id === to.socket;
  }
  send(to: SendTarget, message: ServerMessage): void {
    const text = JSON.stringify(ServerMessageSchema.parse(message)); // only schema-valid messages leave the room
    for (const ws of this.ctx.getWebSockets()) {
      if (this.match(ws, to)) this.trySend(ws, text);
    }
  }
  private trySend(ws: WebSocket, text: string): void {
    try {
      ws.send(text);
    } catch {
      log({ event: "socket_failed", kind: "send" }); // the socket is closing; its close event follows
    }
  }
  close(to: CloseTarget, code: number): void {
    for (const ws of this.ctx.getWebSockets()) {
      if (!this.match(ws, to)) continue;
      try {
        ws.close(code);
      } catch {
        log({ event: "socket_failed", kind: "close" });
      }
    }
  }
}
