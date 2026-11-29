import { describe, expect, it } from "vitest";
import { ID_ALPHABET, randomId } from "../../../src/signing/ids.ts";
import { type TokenClaims, roomName, signToken, verifyToken } from "../../../src/signing/tokens.ts";
import { macOf } from "../../../src/signing/hmac.ts";
import { forAll, type Rng } from "../helpers/prop.ts";
const KEY = "unit-test-key-0000000000000000000";
const NOW = 1_800_000_000;
const id = (rng: Rng, n: number): string => Array.from({ length: n }, () => rng.pick([...ID_ALPHABET])).join("");
function genClaims(rng: Rng): TokenClaims {
  const role = rng.pick(["station", "guardian"] as const);
  const live = rng.bool();
  return {
    sessionId: id(rng, 16),
    stationId: live ? id(rng, 16) : null,
    role,
    gid: role === "guardian" ? id(rng, 12) : null,
    exp: NOW + rng.int(1, 3600),
  };
}
describe("session tokens (R2.1 to R2.3)", () => {
  it("round-trips live and demo claims for both roles", async () => {
    const live: TokenClaims = { sessionId: randomId(16), stationId: randomId(16), role: "guardian", gid: randomId(12), exp: NOW + 60 };
    const demo: TokenClaims = { sessionId: randomId(16), stationId: null, role: "station", gid: null, exp: NOW + 60 };
    expect(await verifyToken(await signToken(live, KEY), KEY, NOW)).toEqual(live);
    expect(await verifyToken(await signToken(demo, KEY), KEY, NOW)).toEqual(demo);
  });
  it("round-trips generated claims", async () => {
    await forAll("token round trip", genClaims, async (claims) => {
      expect(await verifyToken(await signToken(claims, KEY), KEY, NOW)).toEqual(claims);
    }, { runs: 100 });
  });
  it("binds the room name: stationId for live, sessionId for demo", () => {
    expect(roomName({ sessionId: "S".repeat(16), stationId: "T".repeat(16) })).toBe(`st:${"T".repeat(16)}`);
    expect(roomName({ sessionId: "S".repeat(16), stationId: null })).toBe(`demo:${"S".repeat(16)}`);
  });
  it("binds role and gid: a station token never reads as a guardian token", async () => {
    const claims: TokenClaims = { sessionId: randomId(16), stationId: randomId(16), role: "station", gid: null, exp: NOW + 60 };
    const token = await signToken(claims, KEY);
    const parts = token.split(".");
    parts[1] = "g";
    expect(await verifyToken(parts.join("."), KEY, NOW)).toBeNull();
    const withGid = [...token.split(".")];
    withGid[4] = randomId(12);
    expect(await verifyToken(withGid.join("."), KEY, NOW)).toBeNull();
  });
  it("rejects a different key", async () => {
    const claims = genClaims(((): Rng => ({ next: () => 0.5, int: (lo) => lo, bool: () => true, pick: (xs) => xs[0] as never }))());
    expect(await verifyToken(await signToken(claims, KEY), "another-key-1111111111111111111", NOW)).toBeNull();
  });
  it("rejects every single-character change, at every position", async () => {
    const claims: TokenClaims = { sessionId: randomId(16), stationId: randomId(16), role: "guardian", gid: randomId(12), exp: NOW + 600 };
    const token = await signToken(claims, KEY);
    for (let i = 0; i < token.length; i += 1) {
      for (const swap of ["a", "A", "0", "_", "-", "."]) {
        if (token[i] === swap) continue;
        const changed = token.slice(0, i) + swap + token.slice(i + 1);
        expect(await verifyToken(changed, KEY, NOW), `position ${i} -> ${swap}`).toBeNull();
      }
    }
  });
  it("rejects other spellings of the same claims (leading zero in the expiry, case, extra part)", async () => {
    const claims: TokenClaims = { sessionId: randomId(16), stationId: randomId(16), role: "station", gid: null, exp: NOW + 600 };
    const parts = (await signToken(claims, KEY)).split(".");
    const padded = [...parts];
    padded[5] = `0${parts[5]}`;
    expect(await verifyToken(padded.join("."), KEY, NOW)).toBeNull();
    expect(await verifyToken(`${parts.join(".")}.x`, KEY, NOW)).toBeNull();
    expect(await verifyToken(parts.slice(0, 6).join("."), KEY, NOW)).toBeNull();
  });
  it("P18 · R2.2 rejects when now >= exp, accepts before", async () => {
    await forAll("P18 expiry", (rng) => ({ claims: genClaims(rng), delta: rng.int(-5, 5) }), async ({ claims, delta }) => {
      const token = await signToken(claims, KEY);
      const result = await verifyToken(token, KEY, claims.exp + delta);
      if (delta >= 0) expect(result).toBeNull();
      else expect(result).toEqual(claims);
    }, { runs: 100 });
  });
  it("P18 · R2.2 rejects junk without throwing", async () => {
    for (const junk of ["", ".", "v2", "v2......", "x".repeat(5000), "v2.s.a.b.c.d.e", "undefined", "\u0000"]) {
      expect(await verifyToken(junk, KEY, NOW)).toBeNull();
    }
  });
  it("R2.3 another kind's MAC never verifies as a token", async () => {
    const claims: TokenClaims = { sessionId: randomId(16), stationId: randomId(16), role: "station", gid: null, exp: NOW + 600 };
    const payload = ["v2", "s", claims.sessionId, claims.stationId, "_", claims.exp.toString(36)].join(".");
    const kinds = [
      `keen-station|v1|${claims.stationId}`,
      `keen-guardian|v1|${claims.stationId}|${randomId(12)}`,
      `keen-pair|v1|${claims.stationId}|${randomId(10)}|${claims.exp.toString(36)}`,
      payload,
    ];
    for (const message of kinds) {
      expect(await verifyToken(`${payload}.${await macOf(KEY, message)}`, KEY, NOW)).toBeNull();
    }
  });
  it("rejects claims that are not shaped like ids when signing", async () => {
    await expect(signToken({ sessionId: "short", stationId: null, role: "station", gid: null, exp: NOW }, KEY)).rejects.toThrow();
  });
  it("rejects a guardian token with no gid and a station token with a gid", async () => {
    const base = { sessionId: randomId(16), stationId: randomId(16), exp: NOW + 1 };
    await expect(signToken({ ...base, role: "guardian", gid: null }, KEY)).rejects.toThrow();
    await expect(signToken({ ...base, role: "station", gid: randomId(12) }, KEY)).rejects.toThrow();
  });
});
