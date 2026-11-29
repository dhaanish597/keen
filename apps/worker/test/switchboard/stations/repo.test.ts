import { beforeEach, describe, expect, it } from "vitest";
import { type StationRepo, createStationRepo } from "../../../src/stations/repo.ts";
import { migratedD1 } from "../helpers/sqlite-d1.ts";
let repo: StationRepo;
let raw: Awaited<ReturnType<typeof migratedD1>>["raw"];
const guardian = (id: string, chatId: number | null) => ({
  id, channel: chatId === null ? ("seance" as const) : ("telegram" as const), chatId, lang: "en" as const,
});
const redeem = (nonce: string, g: ReturnType<typeof guardian>, now = 100, stationId = "station-aaaaaaaa") =>
  repo.redeem({ nonce, stationId, now, guardian: g, maxGuardians: 5 });
beforeEach(async () => {
  const fake = await migratedD1();
  raw = fake.raw;
  repo = createStationRepo(fake.db);
  await repo.createStation({ id: "station-aaaaaaaa", nickname: "Amma", lang: "en", createdAt: 1 });
  await repo.createStation({ id: "station-bbbbbbbb", nickname: "Nana", lang: "hi", createdAt: 1 });
});
describe("StationRepo (R3.4, R3.5, R4.2, R6, R18.2)", () => {
  it("creates and reads a station, and answers null for an unknown one", async () => {
    expect(await repo.getStation("station-aaaaaaaa")).toEqual({ id: "station-aaaaaaaa", nickname: "Amma", lang: "en", createdAt: 1 });
    expect(await repo.getStation("nope")).toBeNull();
  });
  it("redeems a valid code: paired, code used, guardian listed", async () => {
    await repo.insertCode("n1", "station-aaaaaaaa", 1000);
    expect(await redeem("n1", guardian("g1xxxxxxxxxx", 42))).toBe("paired");
    expect(await repo.listGuardians("station-aaaaaaaa")).toEqual([
      { id: "g1xxxxxxxxxx", stationId: "station-aaaaaaaa", channel: "telegram", chatId: 42, lang: "en", createdAt: 100 },
    ]);
    expect(await redeem("n1", guardian("g2xxxxxxxxxx", 43))).toBe("used");
    expect(await repo.listGuardians("station-aaaaaaaa")).toHaveLength(1);
  });
  it("answers expired for an expired, unknown or other station's code, and adds nobody", async () => {
    await repo.insertCode("old", "station-aaaaaaaa", 100);
    await repo.insertCode("other", "station-bbbbbbbb", 1000);
    expect(await redeem("old", guardian("g1xxxxxxxxxx", 42), 100)).toBe("expired");
    expect(await redeem("nonce-unknown", guardian("g2xxxxxxxxxx", 42))).toBe("expired");
    expect(await redeem("other", guardian("g3xxxxxxxxxx", 42))).toBe("expired");
    expect(await repo.listGuardians("station-aaaaaaaa")).toHaveLength(0);
    expect(await repo.listGuardians("station-bbbbbbbb")).toHaveLength(0);
  });
  it("answers already_paired for the same chat and leaves the code unused", async () => {
    await repo.insertCode("n1", "station-aaaaaaaa", 1000);
    await repo.insertCode("n2", "station-aaaaaaaa", 1000);
    expect(await redeem("n1", guardian("g1xxxxxxxxxx", 42))).toBe("paired");
    expect(await redeem("n2", guardian("g2xxxxxxxxxx", 42))).toBe("already_paired");
    expect(raw.prepare("SELECT used_at FROM pairing_codes WHERE nonce='n2'").get()).toEqual({ used_at: null });
    expect(await repo.listGuardians("station-aaaaaaaa")).toHaveLength(1);
  });
  it("answers full at 5 guardians and leaves the code unused", async () => {
    for (let i = 0; i < 6; i += 1) await repo.insertCode(`n${i}`, "station-aaaaaaaa", 1000);
    for (let i = 0; i < 5; i += 1) expect(await redeem(`n${i}`, guardian(`g${i}xxxxxxxxxx`, 100 + i))).toBe("paired");
    expect(await redeem("n5", guardian("g5xxxxxxxxxx", 200))).toBe("full");
    expect(raw.prepare("SELECT used_at FROM pairing_codes WHERE nonce='n5'").get()).toEqual({ used_at: null });
    expect(await repo.listGuardians("station-aaaaaaaa")).toHaveLength(5);
  });
  it("seance guardians pair through the same path, without a chat", async () => {
    await repo.insertCode("n1", "station-aaaaaaaa", 1000);
    expect(await redeem("n1", guardian("g1xxxxxxxxxx", null))).toBe("paired");
    expect((await repo.findGuardian("g1xxxxxxxxxx"))?.channel).toBe("seance");
  });
  it("deleteGuardian removes one row and returns it; a wrong station deletes nothing", async () => {
    await repo.insertCode("n1", "station-aaaaaaaa", 1000);
    await redeem("n1", guardian("g1xxxxxxxxxx", 42));
    expect(await repo.deleteGuardian("station-bbbbbbbb", "g1xxxxxxxxxx")).toBeNull();
    expect((await repo.deleteGuardian("station-aaaaaaaa", "g1xxxxxxxxxx"))?.chatId).toBe(42);
    expect(await repo.findGuardian("g1xxxxxxxxxx")).toBeNull();
    expect(await repo.deleteGuardian("station-aaaaaaaa", "g1xxxxxxxxxx")).toBeNull();
  });
  it("a deleted guardian's code stays used, so a link cannot be replayed (P26)", async () => {
    await repo.insertCode("n1", "station-aaaaaaaa", 1000);
    await redeem("n1", guardian("g1xxxxxxxxxx", 42));
    await repo.deleteGuardian("station-aaaaaaaa", "g1xxxxxxxxxx");
    expect(await redeem("n1", guardian("g2xxxxxxxxxx", 42))).toBe("used");
  });
  it("deleteChat (/stop) removes every row for that chat across stations", async () => {
    await repo.insertCode("n1", "station-aaaaaaaa", 1000);
    await repo.insertCode("n2", "station-bbbbbbbb", 1000);
    await redeem("n1", guardian("g1xxxxxxxxxx", 42));
    await redeem("n2", guardian("g2xxxxxxxxxx", 42), 100, "station-bbbbbbbb");
    const removed = await repo.deleteChat(42);
    expect(removed.map((g) => g.id).sort()).toEqual(["g1xxxxxxxxxx", "g2xxxxxxxxxx"]);
    expect(await repo.deleteChat(42)).toEqual([]);
  });
  it("deleteStation removes the station, its guardians and its codes, and returns the guardians", async () => {
    await repo.insertCode("n1", "station-aaaaaaaa", 1000);
    await repo.insertCode("n2", "station-aaaaaaaa", 1000);
    await redeem("n1", guardian("g1xxxxxxxxxx", 42));
    const removed = await repo.deleteStation("station-aaaaaaaa");
    expect(removed.map((g) => g.id)).toEqual(["g1xxxxxxxxxx"]);
    expect(await repo.getStation("station-aaaaaaaa")).toBeNull();
    expect(raw.prepare("SELECT COUNT(*) AS n FROM pairing_codes WHERE station_id='station-aaaaaaaa'").get()).toEqual({ n: 0 });
    expect(await repo.getStation("station-bbbbbbbb")).not.toBeNull();
  });
  it("deleteExpiredCodes removes only codes whose expiry has passed", async () => {
    await repo.insertCode("old", "station-aaaaaaaa", 100);
    await repo.insertCode("edge", "station-aaaaaaaa", 200);
    await repo.insertCode("new", "station-aaaaaaaa", 300);
    expect(await repo.deleteExpiredCodes(200)).toBe(2);
    expect(raw.prepare("SELECT nonce FROM pairing_codes").all()).toEqual([{ nonce: "new" }]);
  });
});
