// ops-hardening 1.2 (R1.5): the CSP watcher used by the Playwright sweep, driven by a fake page.
import { describe, expect, test } from "vitest";
import { isCspMessage, watchCsp } from "../../tests/e2e/support/csp.ts";

function fakePage() {
  const handlers = [];
  return { page: { on: (event, handler) => { if (event === "console") handlers.push(handler); } }, emit: (type, text) => handlers.forEach((h) => h({ type: () => type, text: () => text })) };
}

describe("isCspMessage", () => {
  test.each([
    "Refused to connect to 'wss://keen.test/ws/sessions/x' because it violates the following Content Security Policy directive: \"connect-src 'self'\".",
    "[Error] Refused to load https://evil.example/a.js because it does not appear in the script-src directive of the Content Security Policy.",
    "Refused to apply inline style because it violates the following content-security-policy directive",
  ])("matches %s", (text) => expect(isCspMessage(text)).toBe(true));
  test.each(["Failed to load resource: 404", "WebSocket connection closed 1006", "policy of the company"])("ignores %s", (text) => expect(isCspMessage(text)).toBe(false));
});

describe("watchCsp", () => {
  test("passes a page with no CSP messages", () => {
    const { page, emit } = fakePage();
    const watch = watchCsp(page);
    emit("log", "hello");
    emit("error", "Failed to load resource: 404");
    expect(() => watch.assertNone("/")).not.toThrow();
  });

  test("fails with the route and the message when the CSP blocks something", () => {
    const { page, emit } = fakePage();
    const watch = watchCsp(page);
    emit("error", "Refused to connect to wss://x because it violates the following Content Security Policy directive: connect-src");
    expect(() => watch.assertNone("/seance/demo")).toThrow(/\/seance\/demo.*connect-src/);
    expect(watch.violations()).toHaveLength(1);
  });

  test("catches warnings and logs, not only errors", () => {
    const { page, emit } = fakePage();
    const watch = watchCsp(page);
    emit("warning", "Content Security Policy blocked an inline script");
    expect(watch.violations()).toHaveLength(1);
  });

  test("truncates a very long message", () => {
    const { page, emit } = fakePage();
    const watch = watchCsp(page);
    emit("error", `Content Security Policy ${"x".repeat(5000)}`);
    expect(watch.violations()[0].length).toBeLessThanOrEqual(300);
  });
});
