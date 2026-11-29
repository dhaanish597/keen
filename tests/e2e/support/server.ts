// The built app on a local Worker (scripts/e2e-server.mjs): where the accessibility sweep runs.
import type { Page } from "@playwright/test";
export const WORKER_URL = "http://localhost:8787";
export type Scope = Readonly<{ lang: "en" | "hi" | "ta"; calm: boolean }>;
const CONSENT = { version: 1, at: "2026-11-29T00:00:00.000Z" };
/**
 * Both settings scopes before the page loads: the station's keen.settings (consent given, set up) and
 * the viewer's keen.viewer. A test sets what it needs, so a stored choice of an earlier test never leaks.
 */
export async function seedScopes(page: Page, scope: Scope): Promise<void> {
  await page.addInitScript(({ s, consent }) => {
    // Only when absent, so a choice made in the test survives a reload.
    const put = (key: string, value: unknown): void => { if (localStorage.getItem(key) === null) localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value)); };
    put("keen.settings", { consent, lang: s.lang, forParent: s.calm, calm: s.calm, sound: "off" });
    put("keen.viewer", { lang: s.lang, calm: s.calm, sound: "off" });
    put("keen.station", { stationId: "s".repeat(16), credential: "cred-e2e", nickname: "Amma", lang: s.lang });
    put("keen.setup.done", "1");
  }, { s: scope, consent: CONSENT });
}
/** No model call from the sweep: /api/analyze answers lexicon-only, even where a key sits in .dev.vars. */
export async function answerAnalyzeLexiconOnly(page: Page): Promise<void> {
  await page.route("**/api/analyze", (route) =>
    route.fulfill({ json: { ok: true, signals: [], provider: "lexicon", model: "lexicon", latencyMs: 3, degraded: true } }),
  );
}
/**
 * WebKit upgrades every subresource of a page whose CSP has `upgrade-insecure-requests`, even on
 * http://localhost, so nothing loads. The WebKit smoke drops that one directive from the document
 * response and keeps the rest of the CSP; the production site is https, where it does no harm.
 */
export async function keepHttpOnLocalhost(page: Page): Promise<void> {
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.continue();
    const response = await route.fetch();
    const headers = { ...response.headers() };
    headers["content-security-policy"] = (headers["content-security-policy"] ?? "").replace(/;?\s*upgrade-insecure-requests/, "");
    await route.fulfill({ response, headers });
  });
}
