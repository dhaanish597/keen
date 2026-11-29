// A D1Database stand-in over node:sqlite, so the real SQL and migrations run in tests. `batch`
// runs in one transaction and returns rows for statements with RETURNING, like D1 does.
// node:sqlite is loaded through a variable specifier so the Worker tsconfig (no Node types)
// does not need to resolve it.
type Row = Record<string, unknown>;
type Info = { changes: number | bigint; lastInsertRowid: number | bigint };
type Prepared = { run: (...p: unknown[]) => Info; all: (...p: unknown[]) => Row[]; get: (...p: unknown[]) => Row | undefined };
export type RawSqlite = { exec: (sql: string) => void; prepare: (sql: string) => Prepared; close: () => void };
const NODE_SQLITE = "node:sqlite";
const NODE_FS = "node:fs";
const NODE_PATH = "node:path";
const NODE_URL = "node:url";
type Result<T> = { success: true; results: T[]; meta: { changes: number; last_row_id: number } };
const RETURNING = /\bRETURNING\b/i;
class Statement {
  readonly raw: RawSqlite;
  readonly sql: string;
  readonly params: readonly unknown[];
  constructor(raw: RawSqlite, sql: string, params: readonly unknown[] = []) {
    this.raw = raw;
    this.sql = sql;
    this.params = params;
  }
  bind(...values: unknown[]): Statement {
    return new Statement(this.raw, this.sql, values);
  }
  async run<T = Row>(): Promise<Result<T>> {
    if (RETURNING.test(this.sql)) return this.all<T>();
    const info = this.raw.prepare(this.sql).run(...this.params);
    return { success: true, results: [], meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
  }
  async all<T = Row>(): Promise<Result<T>> {
    const results = this.raw.prepare(this.sql).all(...this.params) as T[];
    return { success: true, results, meta: { changes: results.length, last_row_id: 0 } };
  }
  async first<T = Row>(column?: string): Promise<T | null> {
    const row = this.raw.prepare(this.sql).get(...this.params);
    if (row === undefined) return null;
    return (column === undefined ? row : row[column]) as T;
  }
}
export type SqliteD1 = Readonly<{ db: D1Database; raw: RawSqlite }>;
export async function createSqliteD1(): Promise<SqliteD1> {
  const mod = (await import(/* @vite-ignore */ NODE_SQLITE)) as { DatabaseSync: new (path: string) => RawSqlite };
  const raw = new mod.DatabaseSync(":memory:");
  // D1 runs one batch at a time per database; a queue gives the same order here.
  let queue: Promise<unknown> = Promise.resolve();
  const runBatch = async (statements: readonly Statement[]) => {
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
  };
  const db = {
    prepare: (sql: string) => new Statement(raw, sql),
    batch(statements: readonly Statement[]) {
      const next = queue.then(() => runBatch(statements));
      queue = next.catch(() => undefined);
      return next;
    },
  };
  return { db: db as unknown as D1Database, raw };
}
export type Migration = Readonly<{ name: string; sql: string }>;
type Fs = { readdirSync: (p: string) => string[]; readFileSync: (p: string, e: string) => string };
type PathMod = { join: (...p: string[]) => string; dirname: (p: string) => string };
export async function readMigrations(): Promise<readonly Migration[]> {
  const fs = (await import(/* @vite-ignore */ NODE_FS)) as Fs;
  const path = (await import(/* @vite-ignore */ NODE_PATH)) as PathMod;
  const url = (await import(/* @vite-ignore */ NODE_URL)) as { fileURLToPath: (u: string) => string };
  const here = path.dirname(url.fileURLToPath((import.meta as unknown as { url: string }).url));
  const dir = path.join(here, "../../migrations");
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((name) => ({ name, sql: fs.readFileSync(path.join(dir, name), "utf8") }));
}
/** A fresh database with every migration applied in file-name order. */
export async function migratedD1(): Promise<SqliteD1> {
  const fake = await createSqliteD1();
  for (const migration of await readMigrations()) fake.raw.exec(migration.sql);
  return fake;
}
