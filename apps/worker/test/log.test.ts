// ops-hardening 3.1 (R7.4, R7.6): the closed log schema and the unhandled-error handler.
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { LOG_EVENTS, LogEventSchema, log } from "../src/log.ts";
import type { AppEnv } from "../src/app.ts";
import { unhandled } from "../src/policy/unhandled.ts";

const MARKER = "MARKER_9f3a1c7e";
const capture = () => {
  const lines: string[] = [];
  return { lines, sink: (line: string) => void lines.push(line) };
};

describe("LogEventSchema (R7.4)", () => {
  it("accepts a content-free event", () => {
    const event = { event: "telemetry_failed", route: "/api/analyze", kind: "TypeError", status: 500, provider: "groq", model: "openai/gpt-oss-20b", latencyMs: 12, outcome: "timeout", count: 3 };
    expect(LogEventSchema.safeParse(event).success).toBe(true);
  });

  it("accepts a bad-row event with a random tombstone id, and rejects an id that is free text", () => {
    expect(LogEventSchema.safeParse({ event: "tombstone_bad_row", id: "Ab3_-Zx9Kq2L" }).success).toBe(true);
    expect(LogEventSchema.safeParse({ event: "tombstone_bad_row", id: `${MARKER} some text` }).success).toBe(false);
  });
  it("tombstone_bad_row is an error event", () => {
    const seen: string[] = [];
    log({ event: "tombstone_bad_row", id: "Ab3_-Zx9Kq2L" }, (_line, event) => void seen.push(event));
    expect(seen).toEqual(["tombstone_bad_row"]);
    expect(LOG_EVENTS).toContain("tombstone_bad_row");
  });
  it("rejects an unknown field, so a message or body cannot ride along", () => {
    expect(LogEventSchema.safeParse({ event: "unhandled", message: MARKER }).success).toBe(false);
    expect(LogEventSchema.safeParse({ event: "unhandled", body: MARKER }).success).toBe(false);
  });

  it("rejects free text in the string fields", () => {
    for (const bad of [
      { event: "unhandled", kind: "Unexpected token 'x' in JSON" },
      { event: "unhandled", kind: `${MARKER}!` },
      { event: "unhandled", route: `/api/${MARKER} something` },
      { event: "unhandled", route: "/".padEnd(49, "a") },
      { event: "unhandled", outcome: "a free sentence" },
      { event: "unhandled", model: "has space" },
      { event: "unhandled", provider: "someone-else" },
      { event: "not_in_the_list" },
      { event: "unhandled", status: 1.5 },
      { event: "unhandled", latencyMs: -1 },
    ]) expect(LogEventSchema.safeParse(bad).success).toBe(false);
  });

  it("has a closed event list that includes the ones the design names", () => {
    for (const name of ["unhandled", "limits_unavailable", "telemetry_failed", "room_state_invalid", "env_missing", "log_rejected"]) {
      expect(LOG_EVENTS).toContain(name);
    }
  });
});

describe("log()", () => {
  it("writes one JSON line that parses back with the schema", () => {
    const { lines, sink } = capture();
    log({ event: "env_missing", kind: "LINK_HMAC_KEY" }, sink);
    expect(lines).toHaveLength(1);
    expect(LogEventSchema.parse(JSON.parse(lines[0] ?? ""))).toEqual({ event: "env_missing", kind: "LINK_HMAC_KEY" });
  });

  it("replaces an invalid event with log_rejected and drops its content", () => {
    const { lines, sink } = capture();
    log({ event: "unhandled", kind: `bad ${MARKER}` } as never, sink);
    expect(lines).toEqual([JSON.stringify({ event: "log_rejected" })]);
    expect(lines.join("")).not.toContain(MARKER);
  });
});

describe("unhandled-error handler (R7.6)", () => {
  function appThatThrows(error: Error) {
    const app = new Hono<AppEnv>();
    app.delete("/api/stations/me/guardians/:gid", () => { throw error; });
    app.onError(unhandled);
    return app;
  }

  it("logs the route pattern and error name, never the message", async () => {
    let parsed: unknown;
    try { JSON.parse(`${MARKER} is what the caller said`); } catch (error) { parsed = error; }
    expect((parsed as Error).message).toContain(MARKER.slice(0, 8)); // the premise: V8 quotes the input
    const app = appThatThrows(parsed as Error);
    const res = await app.request(`/api/stations/me/guardians/${MARKER}`, { method: "DELETE" });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, error: "Something went wrong. Please try again." });
  });

  it("writes only the closed fields (route pattern, kind) to the sink", async () => {
    const { lines, sink } = capture();
    const app = new Hono<AppEnv>();
    app.delete("/api/stations/me/guardians/:gid", () => { throw new SyntaxError(`quotes ${MARKER}`); });
    app.onError((error, c) => unhandled(error, c, sink));
    await app.request(`/api/stations/me/guardians/${MARKER}`, { method: "DELETE" });
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain(MARKER);
    expect(JSON.parse(lines[0] ?? "")).toEqual({ event: "unhandled", route: "/api/stations/me/guardians/:gid", kind: "SyntaxError" });
  });

  it("falls back to a fixed kind when the error name is not a plain identifier", async () => {
    const { lines, sink } = capture();
    const error = new Error("x");
    error.name = `has spaces ${MARKER}`;
    const app = new Hono<AppEnv>();
    app.get("/api/lab", () => { throw error; });
    app.onError((e, c) => unhandled(e, c, sink));
    await app.request("/api/lab");
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({ event: "unhandled", kind: "Error" });
    expect(lines.join("")).not.toContain(MARKER);
  });

  it("reports an unmatched path as unmatched, never the raw path", async () => {
    const { lines, sink } = capture();
    const app = new Hono<AppEnv>();
    app.get("/api/*", () => { throw new Error("x"); });
    app.onError((e, c) => unhandled(e, c, sink));
    await app.request(`/api/${MARKER}`);
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({ route: "unmatched" });
  });
});
