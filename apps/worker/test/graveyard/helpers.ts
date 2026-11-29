// Route-test fixture: a real migrated sqlite D1, the in-memory counter store and a fixed clock.
import { Hono } from "hono";
import type { AppEnv } from "../../src/app.ts";
import type { GraveyardDeps } from "../../src/graveyard/deps.ts";
import { createTombstoneRepo } from "../../src/graveyard/repo.ts";
import { createMemoryCounterStore } from "../../src/limits/memory-counter-store.ts";
import { newSessionId } from "../../src/signing/ids.ts";
import { signToken } from "../../src/signing/tokens.ts";
import { graveyardRoutes } from "../../src/routes/graveyard.ts";
import { migratedD1 } from "../switchboard/helpers/sqlite-d1.ts";

export const KEY = "graveyard-test-key-0000000000000000";
export const ADMIN = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";
export const NOW = Date.parse("2026-11-29T10:00:00Z");
export const ENV = { APP_VERSION: "t" } as unknown as Env;

export type Fixture = Readonly<{
  app: Hono<AppEnv>;
  deps: GraveyardDeps;
  raw: Awaited<ReturnType<typeof migratedD1>>["raw"];
  clock: { now: number };
  logs: string[];
}>;

export async function makeFixture(over: Partial<GraveyardDeps> = {}): Promise<Fixture> {
  const fake = await migratedD1();
  const clock = { now: NOW };
  const logs: string[] = [];
  let n = 0;
  const base: GraveyardDeps = {
    repo: createTombstoneRepo(fake.db),
    counters: createMemoryCounterStore(),
    key: KEY,
    adminToken: ADMIN,
    now: () => clock.now,
    newId: () => `tomb${String((n += 1)).padStart(8, "0")}`,
  };
  const deps = { ...base, ...over };
  const app = new Hono<AppEnv>();
  app.route("/", graveyardRoutes(() => deps));
  return { app, deps, raw: fake.raw, clock, logs };
}

export async function stationToken(over: { stationId?: string | null; role?: "station" | "guardian"; expOffsetS?: number; key?: string } = {}): Promise<string> {
  const role = over.role ?? "station";
  const claims = {
    sessionId: newSessionId(),
    stationId: over.stationId === undefined ? null : over.stationId,
    role,
    gid: role === "guardian" ? "gidgidgidgid" : null,
    exp: Math.floor(NOW / 1000) + (over.expOffsetS ?? 3600),
  };
  return signToken(claims, over.key ?? KEY);
}

export const body = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  family: "digital_arrest", maxStage: 5, trail: [1, 3, 5], explanation: ["explain.signal.payment_demand"],
  lang: "en", day: "2026-11-29", source: "replay", ...over,
});

export function submit(fx: Fixture, token: string | null, payload: unknown, headers: Record<string, string> = {}): Promise<Response> {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload);
  return Promise.resolve(fx.app.request("/api/graveyard", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token === null ? {} : { authorization: `Bearer ${token}` }), ...headers },
    body: text,
  }, ENV));
}

export function admin(fx: Fixture, method: "GET" | "POST", path: string, token: string | null = ADMIN, headers: Record<string, string> = {}): Promise<Response> {
  return Promise.resolve(fx.app.request(path, {
    method, headers: { ...(token === null ? {} : { authorization: `Bearer ${token}` }), ...headers },
  }, ENV));
}

export const listPublic = (fx: Fixture, query = ""): Promise<Response> =>
  Promise.resolve(fx.app.request(`/api/graveyard${query}`, {}, ENV));
