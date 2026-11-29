// calm-accessibility 5.1: the E2E Worker gets a random session-link key for each run, as a dev var.
import { describe, expect, test } from "vitest";
import { E2E_PORT, wranglerDevArgs } from "../lib/e2e-server.mjs";
describe("wranglerDevArgs", () => {
  test("passes a 64-hex LINK_HMAC_KEY as --var and listens on loopback only", () => {
    const args = wranglerDevArgs();
    expect(args.slice(0, 5)).toEqual(["dev", "--port", String(E2E_PORT), "--ip", "127.0.0.1"]);
    expect(args[5]).toBe("--var");
    expect(args[6]).toMatch(/^LINK_HMAC_KEY:[0-9a-f]{64}$/);
  });
  test("a new key for each call, and an explicit key is used as given", () => {
    expect(wranglerDevArgs()[6]).not.toBe(wranglerDevArgs()[6]);
    expect(wranglerDevArgs("k".repeat(8), 9000)).toEqual(["dev", "--port", "9000", "--ip", "127.0.0.1", "--var", "LINK_HMAC_KEY:kkkkkkkk"]);
  });
});
