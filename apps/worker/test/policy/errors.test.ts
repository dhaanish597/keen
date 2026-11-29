// ops-hardening 2.2 / 2.4 (R7.1): the error envelope is built from the api.error.* strings.
import { LOCALES } from "@keen/engine/switchboard";
import { describe, expect, it } from "vitest";
import { MESSAGES } from "../../src/ai/messages.ts";
import { API_ERROR_STRINGS, apiError, defaultKeyFor } from "../../src/errors.ts";

describe("apiError", () => {
  it("builds { ok: false, error } from the English string with the given status", async () => {
    const res = apiError(413, "api.error.too_large");
    expect(res.status).toBe(413);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ ok: false, error: LOCALES.en["api.error.too_large"] });
  });

  it("every api.error.* sentence is at most 200 characters", () => {
    expect(API_ERROR_STRINGS.length).toBeGreaterThanOrEqual(10);
    for (const text of API_ERROR_STRINGS) expect(text.length).toBeLessThanOrEqual(200);
  });

  it("has the keys the design adds (too_large, not_ready) in every language", () => {
    for (const lang of ["en", "hi", "ta"] as const) {
      expect(LOCALES[lang]["api.error.too_large"]).toBeTruthy();
      expect(LOCALES[lang]["api.error.not_ready"]).toBeTruthy();
    }
  });

  it("every sentence the analyze and lab routes send (MESSAGES) is an api.error.* sentence", () => {
    for (const text of Object.values(MESSAGES)) expect(API_ERROR_STRINGS).toContain(text);
  });

  it("maps any error status to a key", () => {
    expect(defaultKeyFor(400)).toBe("api.error.bad_request");
    expect(defaultKeyFor(401)).toBe("api.error.unauthorized");
    expect(defaultKeyFor(403)).toBe("api.error.forbidden");
    expect(defaultKeyFor(404)).toBe("api.error.not_found");
    expect(defaultKeyFor(410)).toBe("api.error.ended");
    expect(defaultKeyFor(413)).toBe("api.error.too_large");
    expect(defaultKeyFor(415)).toBe("api.error.unsupported");
    expect(defaultKeyFor(429)).toBe("api.error.rate_limited");
    expect(defaultKeyFor(503)).toBe("api.error.not_ready");
    expect(defaultKeyFor(500)).toBe("api.error.server");
    expect(defaultKeyFor(418)).toBe("api.error.bad_request");
  });
});
