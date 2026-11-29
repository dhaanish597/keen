// A D1Database stand-in over node:sqlite for tests: the same prepare/bind/run/first/all/batch
// surface the Worker uses, with foreign keys on and `batch` in one transaction like D1.
// node:sqlite is loaded through a variable specifier so the Worker tsconfig (no Node types)
// does not need to resolve it.
type Row = Record<string, unknown>;
type Statement = { run: (...p: unknown[]) => { changes: number | bigint; lastInsertRowid: number | bigint };
  all: (...p: unknown[]) => Row[]; get: (...p: unknown[]) => Row | undefined };
type Sqlite = { exec: (sql: string) => void; prepare: (sql: string) => Statement; close: () => void };
const SQLITE = "node:sqlite";
const FS = "node:fs";
const PATH = "node:path";
const URL_MOD = "node:url";
async function openSqlite(): Promise<Sqlite> {
  const mod = (await import(/* @vite-ignore */ SQLITE)) as { DatabaseSync: new (path: string) => Sqlite };
  const db = new mod.DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  return db;
}
class FakeStatement {
  readonly db: Sqlite;
  readonly sql: string;
  readonly params: readonly unknown[];
  constructor(db: Sqlite, sql: string, params: readonly unknown[] = []) {
    this.db = db;
    this.sql = sql;
    this.params = params;
  }
  bind(...values: unknown[]): FakeStatement { return new FakeStatement(this.db, this.sql, values); }
  async run(): Promise<{ success: true; meta: { changes: number; last_row_id: number } }> {
    const info = this.db.prepare(this.sql).run(...this.params);
    return { success: true, meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
  }
  async all<T = Row>(): Promise<{ success: true; results: T[]; meta: { changes: number } }> {
    return { success: true, results: this.db.prepare(this.sql).all(...this.params) as T[], meta: { changes: 0 } };
  }
  async first<T = Row>(column?: string): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...this.params);
    if (row === undefined) return null;
    return (column === undefined ? row : row[column]) as T;
  }
}
export type FakeD1 = Readonly<{ db: D1Database; raw: Sqlite }>;
export async function createSqliteD1(): Promise<FakeD1> {
  const raw = await openSqlite();
  const db = {
    prepare: (sql: string) => new FakeStatement(raw, sql),
    async batch(statements: readonly FakeStatement[]) {
      raw.exec("BEGIN");
      try {
        const out = [];
        for (const statement of statements) out.push(await statement.run());
        raw.exec("COMMIT");
        return out;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  return { db: db as unknown as D1Database, raw };
}
/** Reads every `migrations/*.sql` that exists, in file-name order. */
export async function readMigrations(): Promise<readonly { name: string; sql: string }[]> {
  const fs = (await import(/* @vite-ignore */ FS)) as { readdirSync: (p: string) => string[]; readFileSync: (p: string, e: string) => string };
  const path = (await import(/* @vite-ignore */ PATH)) as { join: (...p: string[]) => string; dirname: (p: string) => string };
  const url = (await import(/* @vite-ignore */ URL_MOD)) as { fileURLToPath: (u: string) => string };
  const dir = path.join(path.dirname(url.fileURLToPath((import.meta as unknown as { url: string }).url)), "../../../migrations");
  return fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()
    .map((name) => ({ name, sql: fs.readFileSync(path.join(dir, name), "utf8") }));
}
/** A fresh database with every migration applied in order. */
export async function migratedD1(): Promise<FakeD1> {
  const fake = await createSqliteD1();
  for (const migration of await readMigrations()) fake.raw.exec(migration.sql);
  return fake;
}
