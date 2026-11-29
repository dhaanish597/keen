import { describe, expect, it } from "vitest";
import {
  signGuardianKey, signStationCredential, verifyGuardianKey, verifyStationCredential,
} from "../../../src/signing/credentials.ts";
import { macOf } from "../../../src/signing/hmac.ts";
import { randomId } from "../../../src/signing/ids.ts";
import { signToken, verifyToken } from "../../../src/signing/tokens.ts";
const KEY = "unit-test-key-0000000000000000000";
const station = randomId(16);
const gid = randomId(12);
describe("station credential (R2.1, R2.3)", () => {
  it("round-trips and binds the station", async () => {
    const credential = await signStationCredential(station, KEY);
    expect(credential).toMatch(/^v1\.sk\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{43}$/);
    expect(await verifyStationCredential(credential, KEY)).toEqual({ stationId: station });
  });
  it("rejects every single-character change, another key and junk", async () => {
    const credential = await signStationCredential(station, KEY);
    for (let i = 0; i < credential.length; i += 1) {
      const changed = credential.slice(0, i) + (credential[i] === "a" ? "b" : "a") + credential.slice(i + 1);
      expect(await verifyStationCredential(changed, KEY), `position ${i}`).toBeNull();
    }
    expect(await verifyStationCredential(credential, "other-key-1111111111111111111111")).toBeNull();
    for (const junk of ["", "v1.sk", "x".repeat(400), `${credential}.x`, `${credential} `]) {
      expect(await verifyStationCredential(junk, KEY)).toBeNull();
    }
  });
});
describe("guardian key", () => {
  it("round-trips and binds station and gid", async () => {
    const guardianKey = await signGuardianKey(station, gid, KEY);
    expect(guardianKey).toMatch(/^v1\.gk\./);
    expect(await verifyGuardianKey(guardianKey, KEY)).toEqual({ stationId: station, gid });
  });
  it("rejects every single-character change", async () => {
    const guardianKey = await signGuardianKey(station, gid, KEY);
    for (let i = 0; i < guardianKey.length; i += 1) {
      const changed = guardianKey.slice(0, i) + (guardianKey[i] === "a" ? "b" : "a") + guardianKey.slice(i + 1);
      expect(await verifyGuardianKey(changed, KEY), `position ${i}`).toBeNull();
    }
  });
});
describe("cross-kind rejection (R2.3)", () => {
  it("a station credential is not a guardian key, and neither is a token", async () => {
    const credential = await signStationCredential(station, KEY);
    const guardianKey = await signGuardianKey(station, gid, KEY);
    const token = await signToken({ sessionId: randomId(16), stationId: station, role: "station", gid: null, exp: 2_000_000_000 }, KEY);
    expect(await verifyGuardianKey(credential, KEY)).toBeNull();
    expect(await verifyStationCredential(guardianKey, KEY)).toBeNull();
    expect(await verifyStationCredential(token, KEY)).toBeNull();
    expect(await verifyGuardianKey(token, KEY)).toBeNull();
    expect(await verifyToken(credential, KEY, 0)).toBeNull();
    expect(await verifyToken(guardianKey, KEY, 0)).toBeNull();
  });
  it("a station MAC grafted into a guardian key does not verify", async () => {
    const stationMac = await macOf(KEY, `keen-station|v1|${station}`);
    expect(await verifyGuardianKey(`v1.gk.${station}.${gid}.${stationMac}`, KEY)).toBeNull();
    const guardianMac = await macOf(KEY, `keen-guardian|v1|${station}|${gid}`);
    expect(await verifyStationCredential(`v1.sk.${station}.${guardianMac}`, KEY)).toBeNull();
  });
});
