// Builds the real ports from the Worker bindings. Routes call `makeDeps(c.env)` and nothing else
// touches `env`. Secrets are read here, only from `env`, and never logged.
import { createD1CounterStore } from "../limits/d1-counter-store.ts";
import { createTelegramClient } from "../telegram/client.ts";
import type { SessionRoom } from "../session-room.ts";
import type { Deps, DepsFactory, HangupResult, RoomClient } from "./deps.ts";
import { createStationRepo } from "./repo.ts";
const MIN_KEY_CHARS = 16;
function createRoomClient(namespace: DurableObjectNamespace<SessionRoom>): RoomClient {
  const stub = (room: string) => namespace.getByName(room);
  return {
    init: (room, input) => stub(room).init({ meta: input.meta, guardians: [...input.guardians] }),
    addGuardian: (room, guardian) => stub(room).addGuardian(guardian),
    removeGuardian: (room, gid) => stub(room).removeGuardian(gid),
    end: (room) => stub(room).end(),
    liveFor: (room, gid) => stub(room).liveFor(gid),
    isLive: (room, sessionId) => stub(room).isLive(sessionId),
    telegramHangup: (room, input): Promise<HangupResult> => stub(room).telegramHangup({ ...input }),
    connect: (room, request) => stub(room).fetch(request),
  };
}
export const makeDeps: DepsFactory = (env: Env): Deps => {
  if (typeof env.LINK_HMAC_KEY !== "string" || env.LINK_HMAC_KEY.length < MIN_KEY_CHARS) {
    throw new Error("LINK_HMAC_KEY is missing or too short"); // fail closed; the secret value is never in the message
  }
  return {
    repo: createStationRepo(env.DB),
    counters: createD1CounterStore(env.DB),
    telegram: createTelegramClient({ token: env.TELEGRAM_BOT_TOKEN }),
    rooms: createRoomClient(env.SESSION_ROOM),
    key: env.LINK_HMAC_KEY,
    webhookSecret: env.TELEGRAM_WEBHOOK_SECRET,
    now: () => Date.now(),
  };
};
