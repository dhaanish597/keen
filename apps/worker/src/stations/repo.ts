// D1 repository for stations, guardians and pairing codes (R18.2: these three tables only).
// Pairing lives here until someone unpairs (D14); a call lives in the SessionRoom.
import type { Lang } from "@keen/engine";
export type Channel = "telegram" | "seance";
export type StationRow = Readonly<{ id: string; nickname: string; lang: Lang; createdAt: number }>;
export type GuardianRow = Readonly<{
  id: string; stationId: string; channel: Channel; chatId: number | null; lang: Lang; createdAt: number;
}>;
export type NewGuardian = Readonly<{ id: string; channel: Channel; chatId: number | null; lang: Lang }>;
export type RedeemInput = Readonly<{
  nonce: string; stationId: string; now: number; guardian: NewGuardian; maxGuardians: number;
}>;
export type RedeemResult = "paired" | "already_paired" | "used" | "expired" | "full";
export interface StationRepo {
  createStation(row: StationRow): Promise<void>;
  getStation(stationId: string): Promise<StationRow | null>;
  listGuardians(stationId: string): Promise<readonly GuardianRow[]>;
  insertCode(nonce: string, stationId: string, expiresAt: number): Promise<void>;
  redeem(input: RedeemInput): Promise<RedeemResult>;
  deleteGuardian(stationId: string, gid: string): Promise<GuardianRow | null>;
  deleteChat(chatId: number): Promise<readonly GuardianRow[]>;
  findGuardian(gid: string): Promise<GuardianRow | null>;
  deleteStation(stationId: string): Promise<readonly GuardianRow[]>;
  deleteExpiredCodes(now: number): Promise<number>;
}
type GuardianSql = { id: string; station_id: string; channel: Channel; chat_id: number | null; lang: Lang; created_at: number };
type StationSql = { id: string; nickname: string; lang: Lang; created_at: number };
const GUARDIAN_COLUMNS = "id, station_id, channel, chat_id, lang, created_at";
const toGuardian = (r: GuardianSql): GuardianRow => ({
  id: r.id, stationId: r.station_id, channel: r.channel, chatId: r.chat_id, lang: r.lang, createdAt: r.created_at,
});
// One batch is one D1 transaction. The insert fires only when the code is unused and unexpired,
// the station has room, and the chat is not paired yet; the update burns the code only when this
// batch inserted the guardian. A full station or a repeat chat therefore leaves the code unused.
const INSERT_GUARDIAN = `INSERT INTO guardians (${GUARDIAN_COLUMNS})
  SELECT ?1, ?2, ?3, ?4, ?5, ?6
  WHERE EXISTS (SELECT 1 FROM pairing_codes WHERE nonce = ?7 AND station_id = ?2 AND used_at IS NULL AND expires_at > ?6)
    AND (SELECT COUNT(*) FROM guardians WHERE station_id = ?2) < ?8
    AND (?4 IS NULL OR NOT EXISTS (SELECT 1 FROM guardians WHERE station_id = ?2 AND chat_id = ?4))`;
const BURN_CODE = `UPDATE pairing_codes SET used_at = ?1
  WHERE nonce = ?2 AND used_at IS NULL AND EXISTS (SELECT 1 FROM guardians WHERE id = ?3)`;
const one = <T>(db: D1Database, sql: string, ...values: unknown[]): Promise<T | null> =>
  db.prepare(sql).bind(...values).first<T>();
async function guardiansBy(db: D1Database, where: string, value: unknown): Promise<readonly GuardianRow[]> {
  const sql = `SELECT ${GUARDIAN_COLUMNS} FROM guardians WHERE ${where} ORDER BY created_at, id`;
  return (await db.prepare(sql).bind(value).all<GuardianSql>()).results.map(toGuardian);
}
async function classify(db: D1Database, input: RedeemInput): Promise<RedeemResult> {
  if (await one(db, "SELECT 1 FROM guardians WHERE id = ?1", input.guardian.id)) return "paired";
  const code = await one<{ expires_at: number; used_at: number | null }>(
    db, "SELECT expires_at, used_at FROM pairing_codes WHERE nonce = ?1 AND station_id = ?2", input.nonce, input.stationId);
  if (code === null) return "expired";
  const { chatId } = input.guardian;
  const same = chatId === null ? null : await one(db, "SELECT 1 FROM guardians WHERE station_id = ?1 AND chat_id = ?2", input.stationId, chatId);
  if (same) return "already_paired";
  if (code.used_at !== null) return "used";
  return code.expires_at <= input.now ? "expired" : "full";
}
async function redeem(db: D1Database, input: RedeemInput): Promise<RedeemResult> {
  const g = input.guardian;
  try {
    await db.batch([
      db.prepare(INSERT_GUARDIAN).bind(g.id, input.stationId, g.channel, g.chatId, g.lang, input.now, input.nonce, input.maxGuardians),
      db.prepare(BURN_CODE).bind(input.now, input.nonce, g.id),
    ]);
  } catch (error) {
    // A UNIQUE (station, chat) race loses cleanly; anything else is a real failure.
    if (!/UNIQUE|constraint/i.test(String(error))) throw error;
  }
  return classify(db, input);
}
async function getStation(db: D1Database, stationId: string): Promise<StationRow | null> {
  const row = await one<StationSql>(db, "SELECT id, nickname, lang, created_at FROM stations WHERE id = ?1", stationId);
  return row === null ? null : { id: row.id, nickname: row.nickname, lang: row.lang, createdAt: row.created_at };
}
async function deleteGuardian(db: D1Database, stationId: string, gid: string): Promise<GuardianRow | null> {
  const row = await one<GuardianSql>(db, `SELECT ${GUARDIAN_COLUMNS} FROM guardians WHERE id = ?1 AND station_id = ?2`, gid, stationId);
  if (row === null) return null;
  await db.prepare("DELETE FROM guardians WHERE id = ?1 AND station_id = ?2").bind(gid, stationId).run();
  return toGuardian(row);
}
async function deleteStation(db: D1Database, stationId: string): Promise<readonly GuardianRow[]> {
  const rows = await guardiansBy(db, "station_id = ?1", stationId);
  await db.batch([
    db.prepare("DELETE FROM pairing_codes WHERE station_id = ?1").bind(stationId),
    db.prepare("DELETE FROM guardians WHERE station_id = ?1").bind(stationId),
    db.prepare("DELETE FROM stations WHERE id = ?1").bind(stationId),
  ]);
  return rows;
}
async function deleteChat(db: D1Database, chatId: number): Promise<readonly GuardianRow[]> {
  const rows = await guardiansBy(db, "chat_id = ?1", chatId);
  if (rows.length > 0) await db.prepare("DELETE FROM guardians WHERE chat_id = ?1").bind(chatId).run();
  return rows;
}
export function createStationRepo(db: D1Database): StationRepo {
  return {
    async createStation(row) {
      await db.prepare("INSERT INTO stations (id, nickname, lang, created_at) VALUES (?1, ?2, ?3, ?4)")
        .bind(row.id, row.nickname, row.lang, row.createdAt).run();
    },
    getStation: (stationId) => getStation(db, stationId),
    listGuardians: (stationId) => guardiansBy(db, "station_id = ?1", stationId),
    async insertCode(nonce, stationId, expiresAt) {
      await db.prepare("INSERT INTO pairing_codes (nonce, station_id, expires_at) VALUES (?1, ?2, ?3)")
        .bind(nonce, stationId, expiresAt).run();
    },
    redeem: (input) => redeem(db, input),
    deleteGuardian: (stationId, gid) => deleteGuardian(db, stationId, gid),
    deleteChat: (chatId) => deleteChat(db, chatId),
    async findGuardian(gid) {
      const row = await one<GuardianSql>(db, `SELECT ${GUARDIAN_COLUMNS} FROM guardians WHERE id = ?1`, gid);
      return row === null ? null : toGuardian(row);
    },
    deleteStation: (stationId) => deleteStation(db, stationId),
    async deleteExpiredCodes(now) {
      const result = await db.prepare("DELETE FROM pairing_codes WHERE expires_at <= ?1").bind(now).run();
      return result.meta.changes;
    },
  };
}
