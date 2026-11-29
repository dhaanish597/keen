// What the routes need from the outside world, as ports. Tests pass fakes; `env-deps.ts` builds the
// real ones from the Worker bindings. Routes never touch `env` directly.
import type { CounterStore } from "../limits/counter-store.ts";
import type { TelegramClient } from "../telegram/client.ts";
import type { GuardianSeed, RoomMeta } from "../room/state.ts";
import type { StationRepo } from "./repo.ts";
export type HangupResult = "sent" | "offline" | "expired" | "ignored";
export interface RoomClient {
  init(room: string, input: Readonly<{ meta: RoomMeta; guardians: readonly GuardianSeed[] }>): Promise<void>;
  addGuardian(room: string, guardian: GuardianSeed): Promise<void>;
  removeGuardian(room: string, gid: string): Promise<void>;
  /** Ends the room's session now and deletes its storage (the station was removed mid-call). */
  end(room: string): Promise<void>;
  liveFor(room: string, gid: string): Promise<Readonly<{ sessionId: string; expiresAt: number }> | null>;
  /** Read-only check for `GET /api/seance/status`. */
  isLive(room: string, sessionId: string): Promise<boolean>;
  telegramHangup(room: string, input: Readonly<{ sessionId: string; gid: string; chatId: number }>): Promise<HangupResult>;
  /** Forwards a WebSocket upgrade request to the room. */
  connect(room: string, request: Request): Promise<Response>;
}
export type Deps = Readonly<{
  repo: StationRepo;
  counters: CounterStore;
  telegram: TelegramClient;
  rooms: RoomClient;
  /** `LINK_HMAC_KEY` */
  key: string;
  /** `TELEGRAM_WEBHOOK_SECRET` */
  webhookSecret: string;
  now: () => number;
}>;
export type DepsFactory = (env: Env) => Deps;
