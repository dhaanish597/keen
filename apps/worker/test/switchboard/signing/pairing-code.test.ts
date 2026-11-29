import { describe, expect, it } from "vitest";
import { signStationCredential } from "../../../src/signing/credentials.ts";
import { macOf } from "../../../src/signing/hmac.ts";
import { randomId } from "../../../src/signing/ids.ts";
import { PAIRING_TTL_S, issuePairingCode, readPairingCode } from "../../../src/signing/pairing-code.ts";
import { forAll } from "../helpers/prop.ts";
const KEY = "unit-test-key-0000000000000000000";
const NOW = 1_800_000_000;
const claims = { stationId: randomId(16), nonce: randomId(10), exp: NOW + PAIRING_TTL_S };
describe("pairing code (R2.1 to R2.3, R3.2)", () => {
  it("is 56 characters from [A-Za-z0-9_-] and round-trips", async () => {
    const code = await issuePairingCode(claims, KEY);
    expect(code).toHaveLength(56);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await readPairingCode(code, KEY, NOW)).toEqual(claims);
  });
  it("expires 30 minutes after issue, and the time is exclusive", async () => {
    expect(PAIRING_TTL_S).toBe(30 * 60);
    const code = await issuePairingCode(claims, KEY);
    expect(await readPairingCode(code, KEY, claims.exp - 1)).toEqual(claims);
    expect(await readPairingCode(code, KEY, claims.exp)).toBeNull();
    expect(await readPairingCode(code, KEY, claims.exp + 1)).toBeNull();
  });
  it("rejects every single-character change", async () => {
    const code = await issuePairingCode(claims, KEY);
    for (let i = 0; i < code.length; i += 1) {
      for (const swap of ["a", "Z", "_"]) {
        if (code[i] === swap) continue;
        expect(await readPairingCode(code.slice(0, i) + swap + code.slice(i + 1), KEY, NOW), `position ${i}`).toBeNull();
      }
    }
  });
  it("rejects another key, a truncated MAC, other lengths and other kinds", async () => {
    const code = await issuePairingCode(claims, KEY);
    expect(await readPairingCode(code, "other-key-1111111111111111111111", NOW)).toBeNull();
    expect(await readPairingCode(code.slice(0, 55), KEY, NOW)).toBeNull();
    expect(await readPairingCode(`${code}a`, KEY, NOW)).toBeNull();
    expect(await readPairingCode("", KEY, NOW)).toBeNull();
    expect(await readPairingCode(await signStationCredential(claims.stationId, KEY), KEY, NOW)).toBeNull();
    const stationMac = (await macOf(KEY, `keen-station|v1|${claims.stationId}`)).slice(0, 22);
    expect(await readPairingCode(`${code.slice(0, 34)}${stationMac}`, KEY, NOW)).toBeNull();
  });
  it("round-trips generated claims", async () => {
    await forAll("pairing code round trip", (rng) => ({
      stationId: randomId(16), nonce: randomId(10), exp: rng.int(1, 60_000_000_000),
    }), async (c) => {
      const code = await issuePairingCode(c, KEY);
      expect(await readPairingCode(code, KEY, c.exp - 1)).toEqual(c);
    }, { runs: 100 });
  });
  it("refuses to issue claims that are not shaped like ids", async () => {
    await expect(issuePairingCode({ ...claims, nonce: "short" }, KEY)).rejects.toThrow();
    await expect(issuePairingCode({ ...claims, exp: -1 }, KEY)).rejects.toThrow();
  });
});
