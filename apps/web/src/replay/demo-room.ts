// The room a Replay run uses (replay-graveyard 2.3, 4.2): a demo session (`POST /api/sessions`, mode
// demo, no credential), the station socket opened at once, and the demo family link for the second
// tab. It looks like the live room to the station runtime, which neither knows nor needs to know that
// the call is a replay (requirement 4.4).
import type { Lang } from "@keen/engine";
import { SessionCreateResponseSchema, type ClientMessage } from "@keen/engine/switchboard";
import type { RoomConnection, RoomOpened } from "../station/room.ts";
import { buildWsUrl, createSwitchboardClient, type ClientEvent, type Status, type SwitchboardClient } from "../switchboard/client.ts";

export type DemoSession = Readonly<{ sessionId: string; token: string; demoGuardianUrl: string }>;
export type CreateDemoResult =
  | Readonly<{ ok: true; session: DemoSession }>
  | Readonly<{ ok: false; reason: "rate_limited" | "failed" }>;

export interface DemoRoom extends RoomConnection {
  /** Creates the session and opens the socket. Never throws. */
  create(lang: Lang): Promise<CreateDemoResult>;
  status(): Status;
}

export type DemoRoomOptions = Readonly<{
  fetchFn: typeof fetch;
  location: Readonly<{ protocol: string; host: string }>;
  WebSocketCtor?: typeof WebSocket;
  newId?: () => string;
}>;

const defaultId = (): string => crypto.randomUUID().replaceAll("-", "").slice(0, 16);

async function requestSession(fetchFn: typeof fetch, lang: Lang): Promise<CreateDemoResult> {
  try {
    const response = await fetchFn("/api/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "demo", lang }),
    });
    if (response.status === 429) return { ok: false, reason: "rate_limited" };
    if (!response.ok) return { ok: false, reason: "failed" };
    const parsed = SessionCreateResponseSchema.safeParse(await response.json().catch(() => null));
    if (!parsed.success || parsed.data.mode !== "demo") return { ok: false, reason: "failed" };
    const { sessionId, stationToken, demoGuardianUrl } = parsed.data;
    return { ok: true, session: { sessionId, token: stationToken, demoGuardianUrl } };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

class Room implements DemoRoom {
  private client: SwitchboardClient | null = null;
  private session: DemoSession | null = null;
  private readonly listeners = new Set<(event: ClientEvent) => void>();
  private readonly options: DemoRoomOptions;
  private readonly newId: () => string;
  constructor(options: DemoRoomOptions) {
    this.options = options;
    this.newId = options.newId ?? defaultId;
  }
  async create(lang: Lang): Promise<CreateDemoResult> {
    const result = await requestSession(this.options.fetchFn, lang);
    if (!result.ok) return result;
    this.session = result.session;
    this.client = createSwitchboardClient({
      url: buildWsUrl(this.options.location, result.session.sessionId, "station"),
      token: result.session.token,
      newId: this.newId,
      ...(this.options.WebSocketCtor ? { WebSocketCtor: this.options.WebSocketCtor } : {}),
    });
    this.client.subscribe((event) => this.listeners.forEach((listener) => listener(event)));
    this.client.connect();
    return result;
  }
  /** The station "opens" the session the page already made. */
  async open(): Promise<RoomOpened | null> {
    return this.session === null ? null : { sessionId: this.session.sessionId, token: this.session.token, telegramGuardians: 0 };
  }
  close(): void {
    this.client?.send({ type: "end_session", id: this.newId() });
    this.client?.close();
    this.client = null;
    this.session = null;
  }
  send = (message: ClientMessage): boolean => this.client?.send(message) ?? false;
  ack = (ref: string): boolean => this.client?.ack(ref) ?? false;
  subscribe(listener: (event: ClientEvent) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }
  anyReachable = (): boolean => this.client?.anyReachable() ?? false;
  notified = (): boolean => this.client?.getState().notified ?? false;
  token = (): string | null => this.session?.token ?? null;
  status = (): Status => this.client?.getState().status ?? "closed";
}

export const createDemoRoom = (options: DemoRoomOptions): DemoRoom => new Room(options);
