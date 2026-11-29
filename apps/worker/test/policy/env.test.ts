// ops-hardening 2.3 (R4.3, R6.3): EnvSchema, parseEnv and the missing-secret check.
import { describe, expect, it, vi } from "vitest";
import { EnvSchema, missingSecrets, parseEnv } from "../../src/env.ts";

const KEY = "k".repeat(40);
const WEBHOOK = "w".repeat(24);

describe("parseEnv", () => {
  it("accepts a full environment and keeps bindings", () => {
    const env = { APP_VERSION: "0.0.0", LINK_HMAC_KEY: KEY, TELEGRAM_WEBHOOK_SECRET: WEBHOOK, TELEGRAM_BOT_TOKEN: "t", GROQ_API_KEY: "g", DB: {}, AI: {} };
    expect(EnvSchema.safeParse(env).success).toBe(true);
    expect(parseEnv(env).invalid).toEqual([]);
  });

  it("names a too-short secret as invalid, without its value", () => {
    const parsed = parseEnv({ APP_VERSION: "0", LINK_HMAC_KEY: "short" });
    expect(parsed.invalid).toEqual(["LINK_HMAC_KEY"]);
    expect(JSON.stringify(parsed)).not.toContain("short");
  });

  it("is cached per environment object", () => {
    const env = { APP_VERSION: "0", LINK_HMAC_KEY: KEY };
    expect(parseEnv(env)).toBe(parseEnv(env));
  });
});

describe("missingSecrets", () => {
  it("lists absent and invalid secrets by name only", () => {
    expect(missingSecrets({ APP_VERSION: "0" }, ["LINK_HMAC_KEY"])).toEqual(["LINK_HMAC_KEY"]);
    expect(missingSecrets({ APP_VERSION: "0", LINK_HMAC_KEY: "short" }, ["LINK_HMAC_KEY"])).toEqual(["LINK_HMAC_KEY"]);
    expect(missingSecrets({ APP_VERSION: "0", LINK_HMAC_KEY: "" }, ["LINK_HMAC_KEY"])).toEqual(["LINK_HMAC_KEY"]);
  });

  it("is empty when the needed secrets are fine, whatever else is missing", () => {
    expect(missingSecrets({ APP_VERSION: "0", LINK_HMAC_KEY: KEY }, ["LINK_HMAC_KEY"])).toEqual([]);
    expect(missingSecrets({ APP_VERSION: "0" }, [])).toEqual([]);
  });

  it("needs both secrets for the webhook", () => {
    expect(missingSecrets({ APP_VERSION: "0", LINK_HMAC_KEY: KEY }, ["LINK_HMAC_KEY", "TELEGRAM_WEBHOOK_SECRET"])).toEqual(["TELEGRAM_WEBHOOK_SECRET"]);
  });
});

describe("routes that need a client key (R4.3)", () => {
  it("answer 503 and never compute a key or touch a counter when LINK_HMAC_KEY is missing", async () => {
    const { createApp } = await import("../../src/app.ts");
    const { makeEnv } = await import("./helpers.ts");
    const tryConsume = vi.fn(async () => [true]);
    const app = createApp({ counterStore: () => ({ tryConsume }) });
    for (const key of [undefined, "", "short"]) {
      const env = await makeEnv({ LINK_HMAC_KEY: key });
      for (const path of ["/api/lab"]) {
        const res = await app.request(path, { headers: { "cf-connecting-ip": "203.0.113.1" } }, env);
        expect(res.status).toBe(503);
      }
    }
    expect(tryConsume).not.toHaveBeenCalled();
  });
});
