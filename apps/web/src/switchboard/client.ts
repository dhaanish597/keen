// The station's (and a séance's) socket to the room. The token travels in the subprotocol, never in
// the URL (D15). The client reconnects with a 1, 2, 4, 8 then 15 s backoff, parses every message with
// the shared schema and keeps two facts the station needs: whether a guardian has really been
// notified (R14.3) and whether anyone is reachable at all.
import { ServerMessageSchema } from "@keen/engine/switchboard";
import type { ClientMessage, ServerMessage } from "@keen/engine/switchboard";
export type Status = "connecting" | "open" | "reconnecting" | "closed";
export type ClientEvent =
  | Readonly<{ type: "status"; status: Status; /** The close code, when this status follows a close. */ code?: number }>
  | Readonly<{ type: "message"; message: ServerMessage }>
  | Readonly<{ type: "notified"; via: "telegram" | "seance" | "snapshot"; alertId: string | null }>
  | Readonly<{ type: "hangup_request"; id: string }>
  | Readonly<{ type: "ended"; reason: "station" | "replaced" | "expired" }>;
export type ClientState = Readonly<{ status: Status; notified: boolean }>;
export interface SwitchboardClient {
  connect(): void;
  close(): void;
  send(message: ClientMessage): boolean;
  /** Acknowledge a `hangup_request` the station has shown to its user. */
  ack(ref: string): boolean;
  subscribe(listener: (event: ClientEvent) => void): () => void;
  getState(): ClientState;
  anyReachable(): boolean;
}
export type ClientOptions = Readonly<{
  url: string;
  token: string;
  WebSocketCtor?: typeof WebSocket;
  newId?: () => string;
}>;
export const BACKOFF_MS = [1000, 2000, 4000, 8000, 15_000] as const;
export const PING_MS = 25_000;
// Closes that mean "do not come back": policy, replaced station, unpaired, ended.
const FINAL_CODES: ReadonlySet<number> = new Set([1008, 4001, 4003, 4010]);
export function buildWsUrl(location: Readonly<{ protocol: string; host: string }>, sessionId: string, role: "station" | "guardian"): string {
  const scheme = location.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${location.host}/ws/sessions/${sessionId}?role=${role}`;
}
const defaultId = (): string => crypto.randomUUID().replaceAll("-", "").slice(0, 16);
type Reach = ReadonlyMap<string, boolean>;
function nextReach(reach: Reach, message: ServerMessage): Reach {
  const next = new Map(reach);
  if (message.type === "snapshot") {
    next.clear();
    for (const g of message.guardians) next.set(g.gid, g.reachable);
  } else if (message.type === "presence") {
    const telegram = message.channel === "telegram";
    if (message.state === "unpaired") next.delete(message.gid);
    else if (message.state === "paired") next.set(message.gid, telegram);
    else if (message.state === "joined") next.set(message.gid, true);
    else next.set(message.gid, telegram);
  }
  return next;
}
class Connection implements SwitchboardClient {
  private readonly options: ClientOptions;
  private readonly listeners = new Set<(event: ClientEvent) => void>();
  private socket: WebSocket | null = null;
  private status: Status = "closed";
  private notified = false;
  private attempt = 0;
  private stopped = true;
  private reach: Reach = new Map();
  private retry: ReturnType<typeof setTimeout> | undefined;
  private ping: ReturnType<typeof setInterval> | undefined;
  constructor(options: ClientOptions) {
    this.options = options;
  }
  connect(): void {
    this.stopped = false;
    this.attempt = 0;
    this.open();
  }
  close(): void {
    this.stopped = true;
    this.stopTimers();
    this.socket?.close(1000);
    this.setStatus("closed");
  }
  send(message: ClientMessage): boolean {
    if (this.socket === null || this.socket.readyState !== 1) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }
  ack(ref: string): boolean {
    return this.send({ type: "ack", id: (this.options.newId ?? defaultId)(), ref });
  }
  subscribe(listener: (event: ClientEvent) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  getState(): ClientState {
    return { status: this.status, notified: this.notified };
  }
  anyReachable(): boolean {
    return [...this.reach.values()].some(Boolean);
  }
  private emit(event: ClientEvent): void {
    for (const listener of [...this.listeners]) listener(event);
  }
  private setStatus(next: Status, code?: number): void {
    this.status = next;
    this.emit(code === undefined ? { type: "status", status: next } : { type: "status", status: next, code });
  }
  private stopTimers(): void {
    clearTimeout(this.retry);
    clearInterval(this.ping);
  }
  private open(): void {
    const Ctor = this.options.WebSocketCtor ?? WebSocket;
    this.setStatus(this.attempt === 0 ? "connecting" : "reconnecting");
    const ws = new Ctor(this.options.url, ["keen.v1", `keen.token.${this.options.token}`]);
    this.socket = ws;
    // A socket that close() and connect() replaced may still report its close later; ignore it.
    ws.addEventListener("open", () => { if (ws === this.socket) this.onOpen(ws); });
    ws.addEventListener("message", (event) => { if (ws === this.socket) this.onMessage((event as MessageEvent).data); });
    ws.addEventListener("close", (event) => { if (ws === this.socket) this.onClose((event as CloseEvent).code); });
  }
  private onOpen(ws: WebSocket): void {
    this.attempt = 0;
    this.setStatus("open");
    this.ping = setInterval(() => {
      try { ws.send("ping"); } catch { /* the close event follows */ }
    }, PING_MS);
  }
  private onMessage(data: unknown): void {
    if (typeof data !== "string" || data === "pong") return;
    let json: unknown;
    try { json = JSON.parse(data); } catch { return; }
    const parsed = ServerMessageSchema.safeParse(json);
    if (parsed.success) this.handle(parsed.data);
  }
  private handle(message: ServerMessage): void {
    this.reach = nextReach(this.reach, message);
    this.emit({ type: "message", message });
    if (message.type === "snapshot" && message.notified && !this.notified) {
      this.notified = true; // a station that missed guardian_notified while reconnecting still learns it (L3)
      this.emit({ type: "notified", via: "snapshot", alertId: null });
    }
    if (message.type === "guardian_notified") {
      const first = !this.notified;
      this.notified = true;
      if (first) this.emit({ type: "notified", via: message.via, alertId: message.alertId });
    } else if (message.type === "hangup_request") {
      this.emit({ type: "hangup_request", id: message.id });
    } else if (message.type === "session_ended") {
      this.stopped = true;
      this.emit({ type: "ended", reason: message.reason });
    }
  }
  private onClose(code: number): void {
    this.stopTimers();
    if (this.stopped || FINAL_CODES.has(code)) {
      this.stopped = true;
      this.setStatus("closed", code);
      return;
    }
    const delay = BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)] ?? 15_000;
    this.attempt += 1;
    this.setStatus("reconnecting", code);
    this.retry = setTimeout(() => this.open(), delay);
  }
}
export function createSwitchboardClient(options: ClientOptions): SwitchboardClient {
  return new Connection(options);
}
