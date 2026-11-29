// The station's live room: one session per "Start listening" (POST /api/sessions with the station
// credential), then the switchboard socket. Everything else about the room lives in the
// switchboard client; this file only opens it and hands the station its token.
import type { Lang } from "@keen/engine";
import { SessionCreateResponseSchema, type ClientMessage } from "@keen/engine/switchboard";
import { loadStation } from "../setup/stations-client.ts";
import { buildWsUrl, createSwitchboardClient, type ClientEvent, type SwitchboardClient } from "../switchboard/client.ts";
export type RoomOpened = Readonly<{ sessionId: string; token: string; telegramGuardians: number }>;
export interface RoomConnection {
  /** Creates a live session and opens the socket. Null when there is no station, or the service fails. */
  open(lang: Lang): Promise<RoomOpened | null>;
  /** Sends `end_session`, closes the socket and forgets the token. */
  close(): void;
  send(message: ClientMessage): boolean;
  ack(ref: string): boolean;
  subscribe(listener: (event: ClientEvent) => void): () => void;
  anyReachable(): boolean;
  notified(): boolean;
  /** The station token for `/api/analyze`, while a session is open. */
  token(): string | null;
}
export type RoomOptions = Readonly<{
  fetchFn: typeof fetch;
  /** Where `keen.station` lives (localStorage). */
  storage: Storage;
  location: Readonly<{ protocol: string; host: string }>;
  WebSocketCtor?: typeof WebSocket;
  newId?: () => string;
}>;
const defaultId = (): string => crypto.randomUUID().replaceAll("-", "").slice(0, 16);
async function createSession(options: RoomOptions, credential: string, lang: Lang): Promise<RoomOpened | null> {
  try {
    const response = await options.fetchFn("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${credential}` },
      body: JSON.stringify({ mode: "live", lang }),
    });
    if (!response.ok) return null;
    const parsed = SessionCreateResponseSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success || parsed.data.mode !== "live") return null;
    const telegramGuardians = parsed.data.guardians.filter((g) => g.channel === "telegram").length;
    return { sessionId: parsed.data.sessionId, token: parsed.data.stationToken, telegramGuardians };
  } catch {
    return null;
  }
}
class Room implements RoomConnection {
  private client: SwitchboardClient | null = null;
  private current: string | null = null;
  private readonly listeners = new Set<(event: ClientEvent) => void>();
  private readonly options: RoomOptions;
  private readonly newId: () => string;
  constructor(options: RoomOptions) {
    this.options = options;
    this.newId = options.newId ?? defaultId;
  }
  async open(lang: Lang): Promise<RoomOpened | null> {
    const station = loadStation(this.options.storage);
    if (station === null) return null;
    const opened = await createSession(this.options, station.credential, lang);
    if (opened === null) return null;
    this.current = opened.token;
    this.client = createSwitchboardClient({
      url: buildWsUrl(this.options.location, opened.sessionId, "station"),
      token: opened.token,
      newId: this.newId,
      ...(this.options.WebSocketCtor ? { WebSocketCtor: this.options.WebSocketCtor } : {}),
    });
    this.client.subscribe((event) => this.listeners.forEach((listener) => listener(event)));
    this.client.connect();
    return opened;
  }
  close(): void {
    this.client?.send({ type: "end_session", id: this.newId() });
    this.client?.close();
    this.client = null;
    this.current = null;
  }
  send(message: ClientMessage): boolean {
    return this.client?.send(message) ?? false;
  }
  ack(ref: string): boolean {
    return this.client?.ack(ref) ?? false;
  }
  subscribe(listener: (event: ClientEvent) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }
  anyReachable(): boolean {
    return this.client?.anyReachable() ?? false;
  }
  notified(): boolean {
    return this.client?.getState().notified ?? false;
  }
  token(): string | null {
    return this.current;
  }
}
export const createRoom = (options: RoomOptions): RoomConnection => new Room(options);
