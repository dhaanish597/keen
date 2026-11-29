// D1 repository for tombstones (replay-graveyard 8.1, 8.4, 10.1). Every row read is parsed again with
// `TombstoneSchema`; a row that fails is skipped and reported by id only, never by content.
import { TOMBSTONE_LIMITS, TombstoneSchema, type Tombstone } from "@keen/engine";
import { log } from "../log.ts";
export type Page = Readonly<{ tombstones: readonly Tombstone[]; nextCursor: string | null }>;
export interface TombstoneRepo {
  /** Stores a new submission. Always pending. */
  insert(row: Tombstone): Promise<void>;
  listApproved(cursor: string | null, limit: number): Promise<Page>;
  listPending(limit: number): Promise<readonly Tombstone[]>;
  /** True when a pending row was found and approved. */
  approve(id: string, day: string): Promise<boolean>;
  /** Deletes a row whatever its status. True when a row was deleted. */
  reject(id: string): Promise<boolean>;
  /** Deletes pending rows whose call day is before `day`. Returns the number deleted. */
  deletePendingBefore(day: string): Promise<number>;
}
export type RepoOptions = Readonly<{ onBadRow?: (id: string) => void }>;
type Sql = {
  id: string; status: string; family: string; max_stage: number; trail: string; explanation: string;
  lang: string; day: string; source: string; approved_day: string | null;
};
const COLUMNS = "id, status, family, max_stage, trail, explanation, lang, day, source, approved_day";
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
const fromSql = (r: Sql): unknown => ({
  id: r.id, status: r.status, family: r.family, maxStage: r.max_stage,
  trail: r.trail.split(",").map(Number), explanation: parseJson(r.explanation),
  lang: r.lang, day: r.day, source: r.source, approvedDay: r.approved_day,
});
function parseRows(rows: readonly Sql[], onBadRow: (id: string) => void): readonly Tombstone[] {
  return rows.flatMap((row) => {
    const parsed = TombstoneSchema.safeParse(fromSql(row));
    if (parsed.success) return [parsed.data];
    onBadRow(row.id);
    return [];
  });
}
const logBadRow = (id: string): void => log({ event: "tombstone_bad_row", id });
const CURSOR = /^(\d{4}-\d{2}-\d{2})\.([A-Za-z0-9_-]{12})$/;
const APPROVED_FIRST = `SELECT ${COLUMNS} FROM tombstones WHERE status = 'approved'
  ORDER BY approved_day DESC, id DESC LIMIT ?1`;
const APPROVED_AFTER = `SELECT ${COLUMNS} FROM tombstones WHERE status = 'approved'
  AND (approved_day < ?1 OR (approved_day = ?1 AND id < ?2)) ORDER BY approved_day DESC, id DESC LIMIT ?3`;
async function listApproved(db: D1Database, onBad: (id: string) => void, cursor: string | null, limit: number): Promise<Page> {
  const match = cursor === null ? null : CURSOR.exec(cursor);
  const size = Math.min(Math.max(1, Math.trunc(limit)), TOMBSTONE_LIMITS.pageSize);
  const statement = match === null ? db.prepare(APPROVED_FIRST).bind(size + 1) : db.prepare(APPROVED_AFTER).bind(match[1], match[2], size + 1);
  const rows = (await statement.all<Sql>()).results;
  const shown = rows.slice(0, size);
  const last = shown.at(-1);
  const more = rows.length > size && last !== undefined;
  return { tombstones: parseRows(shown, onBad), nextCursor: more ? `${last.approved_day}.${last.id}` : null };
}
export function createTombstoneRepo(db: D1Database, options: RepoOptions = {}): TombstoneRepo {
  const onBad = options.onBadRow ?? logBadRow;
  return {
    async insert(row) {
      if (row.status !== "pending") throw new Error("a submission is always pending");
      await db.prepare(`INSERT INTO tombstones (${COLUMNS}) VALUES (?1, 'pending', ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL)`)
        .bind(row.id, row.family, row.maxStage, row.trail.join(","), JSON.stringify(row.explanation), row.lang, row.day, row.source)
        .run();
    },
    listApproved: (cursor, limit) => listApproved(db, onBad, cursor, limit),
    async listPending(limit) {
      const size = Math.min(Math.max(1, Math.trunc(limit)), TOMBSTONE_LIMITS.pendingPageSize);
      const sql = `SELECT ${COLUMNS} FROM tombstones WHERE status = 'pending' ORDER BY day ASC, id ASC LIMIT ?1`;
      return parseRows((await db.prepare(sql).bind(size).all<Sql>()).results, onBad);
    },
    async approve(id, day) {
      const sql = "UPDATE tombstones SET status = 'approved', approved_day = ?2 WHERE id = ?1 AND status = 'pending'";
      return (await db.prepare(sql).bind(id, day).run()).meta.changes > 0;
    },
    async reject(id) {
      return (await db.prepare("DELETE FROM tombstones WHERE id = ?1").bind(id).run()).meta.changes > 0;
    },
    async deletePendingBefore(day) {
      return (await db.prepare("DELETE FROM tombstones WHERE status = 'pending' AND day < ?1").bind(day).run()).meta.changes;
    },
  };
}
