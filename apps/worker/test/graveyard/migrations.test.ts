import { describe, expect, it } from "vitest";
import { createSqliteD1, migratedD1, readMigrations } from "../switchboard/helpers/sqlite-d1.ts";

type Col = { name: string; type: string; notnull: number; pk: number };
type Raw = Awaited<ReturnType<typeof migratedD1>>["raw"];
const columns = (raw: Raw, table: string): string[] =>
  (raw.prepare(`PRAGMA table_info(${table})`).all() as Col[]).map((c) => `${c.name}:${c.type}:${c.notnull}:${c.pk}`);

const INSERT = `INSERT INTO tombstones (id, status, family, max_stage, trail, explanation, lang, day, source, approved_day)
  VALUES (?,?,?,?,?,?,?,?,?,?)`;
const good = ["abcdefghijkl", "pending", "digital_arrest", 5, "1,2,3,5", '["explain.signal.payment_demand"]', "en", "2026-11-29", "live", null] as const;
const withValue = (index: number, value: unknown): unknown[] => good.map((v, i) => (i === index ? value : v));

describe("migration 0004_tombstones.sql (replay-graveyard 8.1)", () => {
  it("0001 to 0004 apply in file order on an empty database", async () => {
    const names = (await readMigrations()).map((m) => m.name);
    expect(names.filter((n) => /^000[1-4]_/.test(n))).toHaveLength(4);
    expect(names.find((n) => n.startsWith("0004_"))).toBe("0004_tombstones.sql");
    expect(names).toEqual([...names].sort());
    const { raw } = await createSqliteD1();
    for (const migration of await readMigrations()) expect(() => raw.exec(migration.sql)).not.toThrow();
  });
  it("creates exactly the designed columns", async () => {
    const { raw } = await migratedD1();
    expect(columns(raw, "tombstones")).toEqual([
      "id:TEXT:1:1", "status:TEXT:1:0", "family:TEXT:1:0", "max_stage:INTEGER:1:0", "trail:TEXT:1:0",
      "explanation:TEXT:1:0", "lang:TEXT:1:0", "day:TEXT:1:0", "source:TEXT:1:0", "approved_day:TEXT:0:0",
    ]);
  });
  it("holds no text, session, station, address or fine-grained time column", async () => {
    const { raw } = await migratedD1();
    for (const column of columns(raw, "tombstones")) {
      const name = column.split(":")[0] ?? "";
      expect(name).not.toMatch(/text|transcript|utterance|caller|phone|session|station|^ip|client|_at$|time|^ts$/i);
    }
  });
  it("accepts a pending row and an approved row with a day", async () => {
    const { raw } = await migratedD1();
    const insert = raw.prepare(INSERT);
    expect(() => insert.run(...good)).not.toThrow();
    expect(() => insert.run(...withValue(0, "mnopqrstuvwx").map((v, i) => (i === 1 ? "approved" : i === 9 ? "2026-11-30" : v)))).not.toThrow();
  });
  it.each([
    ["a status outside pending and approved", 1, "rejected"],
    ["an unknown family", 2, "lottery"],
    ["a stage of 2", 3, 2],
    ["a stage of 6", 3, 6],
    ["an empty trail", 4, ""],
    ["a trail over 9 characters", 4, "1,2,3,4,5,1"],
    ["an explanation over 160 characters", 5, `[${'"x"'.repeat(60)}]`],
    ["a language outside en, hi, ta", 6, "fr"],
    ["a day that is not YYYY-MM-DD", 7, "29-11-2026"],
    ["a day with a time", 7, "2026-11-29T10"],
    ["a source outside live and replay", 8, "web"],
    ["an approval day of the wrong length", 9, "2026"],
  ])("CHECK rejects %s", async (_name, index, value) => {
    const { raw } = await migratedD1();
    expect(() => raw.prepare(INSERT).run(...withValue(index, value))).toThrow(/CHECK/i);
  });
  it("CHECK: approved needs an approval day and pending must not have one", async () => {
    const { raw } = await migratedD1();
    const insert = raw.prepare(INSERT);
    expect(() => insert.run(...withValue(1, "approved"))).toThrow(/CHECK/i);
    expect(() => insert.run(...withValue(9, "2026-11-30"))).toThrow(/CHECK/i);
  });
  it("the id is the primary key", async () => {
    const { raw } = await migratedD1();
    const insert = raw.prepare(INSERT);
    insert.run(...good);
    expect(() => insert.run(...good)).toThrow(/UNIQUE|PRIMARY/i);
  });
  it("indexes the public list and the pending cleanup", async () => {
    const { raw } = await migratedD1();
    const names = (raw.prepare("PRAGMA index_list(tombstones)").all() as { name: string }[]).map((i) => i.name);
    expect(names).toEqual(expect.arrayContaining(["tombstones_public", "tombstones_pending_day"]));
  });
});
