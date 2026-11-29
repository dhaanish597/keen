import { describe, it } from "vitest";
import { expect } from "vitest";
import { type StationRepo, createStationRepo } from "../../../src/stations/repo.ts";
import { migratedD1 } from "../helpers/sqlite-d1.ts";
import { type Rng, arrayOf, forAll, shrinkArray } from "../helpers/prop.ts";
type Op =
  | { op: "code"; nonce: number; station: number; ttl: number }
  | { op: "redeem"; nonce: number; station: number; chat: number | null }
  | { op: "delete"; station: number; slot: number }
  | { op: "stop"; chat: number }
  | { op: "tick"; by: number }
  | { op: "drop"; station: number };
const STATIONS = ["station-aaaaaaaa", "station-bbbbbbbb"] as const;
function genOp(rng: Rng): Op {
  const kind = rng.int(0, 9);
  if (kind <= 1) return { op: "code", nonce: rng.int(0, 5), station: rng.int(0, 1), ttl: rng.int(1, 40) };
  if (kind <= 6) return { op: "redeem", nonce: rng.int(0, 5), station: rng.int(0, 1), chat: rng.bool(0.3) ? null : rng.int(1, 8) };
  if (kind === 7) return { op: "delete", station: rng.int(0, 1), slot: rng.int(0, 5) };
  if (kind === 8) return rng.bool() ? { op: "stop", chat: rng.int(1, 8) } : { op: "tick", by: rng.int(1, 30) };
  return { op: "drop", station: rng.int(0, 1) };
}
// An independent in-memory model of the rules in R3.4, R3.5 and R4.2.
type Model = { now: number; codes: Map<string, { station: number; exp: number; used: boolean }>;
  guards: { id: string; station: number; chat: number | null }[]; stations: Set<number> };
function modelRedeem(m: Model, nonce: string, station: number, chat: number | null, id: string): string {
  const code = m.codes.get(nonce);
  if (!code || code.station !== station || !m.stations.has(station)) return "expired";
  if (chat !== null && m.guards.some((g) => g.station === station && g.chat === chat)) return "already_paired";
  if (code.used) return "used";
  if (code.exp <= m.now) return "expired";
  if (m.guards.filter((g) => g.station === station).length >= 5) return "full";
  code.used = true;
  m.guards.push({ id, station, chat });
  return "paired";
}
async function run(ops: readonly Op[]): Promise<void> {
  const fake = await migratedD1();
  const repo: StationRepo = createStationRepo(fake.db);
  const m: Model = { now: 100, codes: new Map(), guards: [], stations: new Set([0, 1]) };
  const pairedNonces = new Map<string, number>();
  for (const [i, s] of STATIONS.entries()) await repo.createStation({ id: s, nickname: `S${i}`, lang: "en", createdAt: 1 });
  let counter = 0;
  for (const op of ops) {
    if (op.op === "code") {
      const nonce = `n${op.nonce}`;
      if (m.codes.has(nonce) || !m.stations.has(op.station)) continue;
      m.codes.set(nonce, { station: op.station, exp: m.now + op.ttl, used: false });
      await repo.insertCode(nonce, STATIONS[op.station] as string, m.now + op.ttl);
    } else if (op.op === "redeem") {
      const id = `g${String(counter++).padStart(11, "0")}`;
      const nonce = `n${op.nonce}`;
      const expected = modelRedeem(m, nonce, op.station, op.chat, id);
      const got = await repo.redeem({ nonce, stationId: STATIONS[op.station] as string, now: m.now,
        guardian: { id, channel: op.chat === null ? "seance" : "telegram", chatId: op.chat, lang: "en" }, maxGuardians: 5 });
      expect(got, `redeem ${JSON.stringify(op)}`).toBe(expected);
      if (got === "paired") pairedNonces.set(nonce, (pairedNonces.get(nonce) ?? 0) + 1);
    } else if (op.op === "delete") {
      const own = m.guards.filter((g) => g.station === op.station);
      const target = own[op.slot % Math.max(own.length, 1)];
      if (!target) continue;
      m.guards = m.guards.filter((g) => g.id !== target.id);
      await repo.deleteGuardian(STATIONS[op.station] as string, target.id);
    } else if (op.op === "stop") {
      m.guards = m.guards.filter((g) => g.chat !== op.chat);
      await repo.deleteChat(op.chat);
    } else if (op.op === "tick") {
      m.now += op.by;
    } else {
      m.stations.delete(op.station);
      m.guards = m.guards.filter((g) => g.station !== op.station);
      for (const [nonce, c] of [...m.codes]) if (c.station === op.station) m.codes.delete(nonce);
      await repo.deleteStation(STATIONS[op.station] as string);
    }
    for (const count of pairedNonces.values()) expect(count).toBeLessThanOrEqual(1);
    for (const [index, id] of STATIONS.entries()) {
      const rows = await repo.listGuardians(id);
      expect(rows.length).toBeLessThanOrEqual(5);
      expect(rows.map((r) => r.id).sort()).toEqual(m.guards.filter((g) => g.station === index).map((g) => g.id).sort());
    }
  }
}
describe("P26 · R3.4, R3.5, R4.2 a pairing code works at most once", () => {
  it("matches the model for generated interleavings of redemptions, deletes and expiries", async () => {
    await forAll("P26", (rng) => arrayOf(rng, 1, 40, genOp), run, { runs: 150, shrink: shrinkArray });
  });
  it("fixed regression: a code redeemed twice by different chats adds one guardian", async () => {
    await run([
      { op: "code", nonce: 0, station: 0, ttl: 30 },
      { op: "redeem", nonce: 0, station: 0, chat: 1 },
      { op: "redeem", nonce: 0, station: 0, chat: 2 },
      { op: "delete", station: 0, slot: 0 },
      { op: "redeem", nonce: 0, station: 0, chat: 2 },
    ]);
  });
});
