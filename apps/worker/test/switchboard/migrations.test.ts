import { describe, expect, it } from "vitest";
import { createSqliteD1, migratedD1, readMigrations } from "./helpers/sqlite-d1.ts";
type Col = { name: string; type: string; notnull: number; pk: number };
async function columns(raw: { prepare: (s: string) => { all: () => unknown[] } }, table: string): Promise<string[]> {
  return (raw.prepare(`PRAGMA table_info(${table})`).all() as Col[]).map((c) => `${c.name}:${c.type}:${c.notnull}:${c.pk}`);
}
describe("migration 0003_stations.sql (R18.1)", () => {
  it("is present and applies after every earlier migration, in file order", async () => {
    const names = (await readMigrations()).map((m) => m.name);
    expect(names).toContain("0003_stations.sql");
    expect(names).toEqual([...names].sort());
    const fake = await createSqliteD1();
    for (const migration of await readMigrations()) fake.raw.exec(migration.sql);
  });
  it("creates exactly the designed columns", async () => {
    const { raw } = await migratedD1();
    expect(await columns(raw, "stations")).toEqual(["id:TEXT:1:1", "nickname:TEXT:1:0", "lang:TEXT:1:0", "created_at:INTEGER:1:0"]);
    expect(await columns(raw, "guardians")).toEqual([
      "id:TEXT:1:1", "station_id:TEXT:1:0", "channel:TEXT:1:0", "chat_id:INTEGER:0:0", "lang:TEXT:1:0", "created_at:INTEGER:1:0",
    ]);
    expect(await columns(raw, "pairing_codes")).toEqual(["nonce:TEXT:1:1", "station_id:TEXT:1:0", "expires_at:INTEGER:1:0", "used_at:INTEGER:0:0"]);
  });
  it("holds no call data: no session, transcript, caller or time-of-call columns", async () => {
    const { raw } = await migratedD1();
    for (const table of ["stations", "guardians", "pairing_codes"]) {
      for (const column of await columns(raw, table)) expect(column).not.toMatch(/session|transcript|utterance|caller|phone|call_/i);
    }
  });
  it("CHECK: a telegram guardian needs a chat id and a seance guardian must not have one", async () => {
    const { raw } = await migratedD1();
    raw.exec("INSERT INTO stations VALUES ('s1','Amma','en',1)");
    const insert = raw.prepare("INSERT INTO guardians (id, station_id, channel, chat_id, lang, created_at) VALUES (?,?,?,?,?,?)");
    expect(() => insert.run("g1", "s1", "telegram", null, "en", 1)).toThrow();
    expect(() => insert.run("g2", "s1", "seance", 42, "en", 1)).toThrow();
    expect(() => insert.run("g3", "s1", "email", null, "en", 1)).toThrow();
    expect(() => insert.run("g4", "s1", "seance", null, "fr", 1)).toThrow();
    expect(() => insert.run("g5", "s1", "telegram", 42, "en", 1)).not.toThrow();
  });
  it("UNIQUE (station, chat): one chat once per station, many seance rows, one chat across stations", async () => {
    const { raw } = await migratedD1();
    raw.exec("INSERT INTO stations VALUES ('s1','Amma','en',1), ('s2','Nana','hi',1)");
    const insert = raw.prepare("INSERT INTO guardians (id, station_id, channel, chat_id, lang, created_at) VALUES (?,?,?,?,?,?)");
    insert.run("g1", "s1", "telegram", 42, "en", 1);
    expect(() => insert.run("g2", "s1", "telegram", 42, "en", 1)).toThrow();
    expect(() => insert.run("g3", "s2", "telegram", 42, "en", 1)).not.toThrow();
    expect(() => insert.run("g4", "s1", "seance", null, "en", 1)).not.toThrow();
    expect(() => insert.run("g5", "s1", "seance", null, "en", 1)).not.toThrow();
  });
  it("foreign keys refuse a guardian or code for a missing station", async () => {
    const { raw } = await migratedD1();
    expect(() => raw.exec("INSERT INTO guardians VALUES ('g','nope','seance',NULL,'en',1)")).toThrow();
    expect(() => raw.exec("INSERT INTO pairing_codes VALUES ('n','nope',1,NULL)")).toThrow();
  });
});
