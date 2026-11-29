// ops-hardening 1.1 (R1.1 to R1.4): check-csp on fixture dists. A fixture is a folder with
// index.html and _headers, like apps/web/dist after a build.
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { checkCsp, hashOf } from "../lib/check-csp.mjs";

const COMMITTED_HEADERS = readFileSync(resolve(import.meta.dirname, "../../apps/web/public/_headers"), "utf8");
// The committed file also carries the hash of the boot script in index.html (calm-accessibility 1.3).
// The fixtures below add and remove inline code themselves, so they start from the file without it.
const REAL_HEADERS = COMMITTED_HEADERS.replace(/ 'sha256-[A-Za-z0-9+/=]+'/g, "");
const made = [];
afterEach(() => {
  while (made.length > 0) rmSync(made.pop(), { recursive: true, force: true });
});

const html = (body = "") =>
  `<!doctype html><html><head><title>Keen</title><script type="module" crossorigin src="/assets/a.js"></script>` +
  `<link rel="stylesheet" href="/assets/a.css">${body}</head><body><div id="root"></div></body></html>`;

function dist({ page = html(), headers = REAL_HEADERS, extraPages = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), "csp-"));
  made.push(root);
  writeFileSync(join(root, "index.html"), page);
  for (const [name, text] of Object.entries(extraPages)) {
    mkdirSync(join(root, name, ".."), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  if (headers !== null) writeFileSync(join(root, "_headers"), headers);
  return root;
}
const withScriptSrc = (extra) => REAL_HEADERS.replace("script-src 'self'", `script-src 'self' ${extra}`);
const withStyleSrc = (extra) => REAL_HEADERS.replace("style-src 'self'", `style-src 'self' ${extra}`);
const text = (r) => r.errors.join("\n");

describe("the committed _headers", () => {
  test("carries exactly the hash of the boot script in apps/web/index.html (calm-accessibility 1.3)", () => {
    const page = readFileSync(resolve(import.meta.dirname, "../../apps/web/index.html"), "utf8");
    const inline = [...page.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => hashOf(m[1]));
    expect(inline).toHaveLength(1);
    expect(COMMITTED_HEADERS).toContain(inline[0]);
  });
  test("passes against a build with no inline script", () => {
    expect(checkCsp(dist()).errors).toEqual([]);
  });

  test("states every directive of R1.1 and the headers of R1.2", () => {
    for (const piece of [
      "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' data: blob:",
      "font-src 'self'", "connect-src 'self'", "media-src 'self' blob:", "manifest-src 'self'",
      "worker-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
      "object-src 'none'", "X-Content-Type-Options: nosniff", "Referrer-Policy: no-referrer",
      "Cross-Origin-Opener-Policy: same-origin", "Strict-Transport-Security: max-age=31536000",
      "microphone=(self)", "screen-wake-lock=(self)", "camera=()", "geolocation=()", "payment=()", "usb=()",
    ]) expect(REAL_HEADERS).toContain(piece);
  });
});

describe("missing or broken _headers", () => {
  test("a dist without _headers fails", () => {
    expect(text(checkCsp(dist({ headers: null })))).toContain("_headers is missing");
  });

  test("a _headers without a /* Content-Security-Policy fails", () => {
    expect(text(checkCsp(dist({ headers: "/assets/*\n  Cache-Control: no-cache\n" })))).toContain("Content-Security-Policy");
  });

  test("a missing dist folder fails instead of throwing", () => {
    expect(checkCsp(join(tmpdir(), "does-not-exist-keen")).errors.length).toBeGreaterThan(0);
  });

  test("a missing security header fails", () => {
    const headers = REAL_HEADERS.replace(/^ {2}X-Content-Type-Options.*\n/m, "");
    expect(text(checkCsp(dist({ headers })))).toContain("X-Content-Type-Options");
  });

  test("a weakened Permissions-Policy fails", () => {
    const headers = REAL_HEADERS.replace("camera=()", "camera=(self)");
    expect(text(checkCsp(dist({ headers })))).toContain("Permissions-Policy");
  });
});

describe("script-src and the inline scripts of the build", () => {
  const boot = "document.documentElement.dataset.mode='day'";
  const bootHash = `'sha256-${createHash("sha256").update(boot).digest("base64")}'`;

  test("hashOf matches CSP's sha256 of the exact text", () => {
    expect(hashOf(boot)).toBe(bootHash);
  });

  test("an inline script without a hash fails and names the hash to add", () => {
    const result = checkCsp(dist({ page: html(`<script>${boot}</script>`) }));
    expect(text(result)).toContain("inline <script>");
    expect(text(result)).toContain(bootHash);
  });

  test("an inline script with its hash passes", () => {
    const result = checkCsp(dist({ page: html(`<script>${boot}</script>`), headers: withScriptSrc(bootHash) }));
    expect(result.errors).toEqual([]);
  });

  test("a stale hash (no inline script has it) fails", () => {
    const stale = `'sha256-${createHash("sha256").update("old").digest("base64")}'`;
    const result = checkCsp(dist({ headers: withScriptSrc(stale) }));
    expect(text(result)).toContain("no inline script");
  });

  test("an edited inline script no longer matches the old hash", () => {
    const result = checkCsp(dist({ page: html(`<script>${boot};</script>`), headers: withScriptSrc(bootHash) }));
    expect(result.errors.length).toBe(2);
  });

  test("inline scripts in every html file of the build are checked", () => {
    const result = checkCsp(dist({ extraPages: { "pair/index.html": html("<script>alert(1)</script>") } }));
    expect(text(result)).toContain("pair/index.html");
  });

  test("a JSON data block needs no hash", () => {
    const result = checkCsp(dist({ page: html(`<script type="application/json">{"a":1}</script>`) }));
    expect(result.errors).toEqual([]);
  });

  test("an inline event handler or style attribute fails", () => {
    expect(text(checkCsp(dist({ page: html().replace("<div", `<div onclick="x()"`) })))).toContain("event handler");
    expect(text(checkCsp(dist({ page: html().replace("<div", `<div style="color:red"`) })))).toContain("style attribute");
  });

  test("an inline <style> without a hash in style-src fails; with it, passes", () => {
    const css = "body{margin:0}";
    expect(text(checkCsp(dist({ page: html(`<style>${css}</style>`) })))).toContain("inline <style>");
    const ok = checkCsp(dist({ page: html(`<style>${css}</style>`), headers: withStyleSrc(hashOf(css)) }));
    expect(ok.errors).toEqual([]);
  });
});

describe("forbidden sources", () => {
  test.each([
    ["'unsafe-inline'", withScriptSrc("'unsafe-inline'")],
    ["'unsafe-eval'", withScriptSrc("'unsafe-eval'")],
    ["wildcard", withScriptSrc("*")],
    ["a wildcard host", withScriptSrc("https://*.example.com")],
    ["another origin", REAL_HEADERS.replace("connect-src 'self'", "connect-src 'self' https://api.example.com")],
    ["a scheme source", REAL_HEADERS.replace("connect-src 'self'", "connect-src 'self' wss:")],
    ["unsafe-inline in style-src", REAL_HEADERS.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")],
  ])("%s fails", (_name, headers) => {
    expect(checkCsp(dist({ headers })).errors.length).toBeGreaterThan(0);
  });

  test("a changed required directive fails (frame-ancestors, default-src, object-src)", () => {
    for (const [from, to] of [
      ["frame-ancestors 'none'", "frame-ancestors 'self'"],
      ["default-src 'none'", "default-src 'self'"],
      ["object-src 'none'", "object-src 'self'"],
    ]) {
      expect(text(checkCsp(dist({ headers: REAL_HEADERS.replace(from, to) })))).toContain(from.split(" ")[0]);
    }
  });

  test("a missing required directive fails", () => {
    expect(text(checkCsp(dist({ headers: REAL_HEADERS.replace(" base-uri 'none';", "") })))).toContain("base-uri");
  });
});
