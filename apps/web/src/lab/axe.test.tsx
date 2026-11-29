// Structural accessibility check of /lab with axe-core. jsdom has no layout, so colour contrast is covered
// by the token ratios (P50) and by the Playwright + axe sweep in tests/e2e.
import { cleanup, render, screen } from "@testing-library/react";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider.tsx";
import LabPage from "./LabPage.tsx";

type Axe = { run: (node: Element, options: object) => Promise<{ violations: { id: string; nodes: unknown[] }[] }> };
const requireFrom = createRequire(createRequire(import.meta.url).resolve("@axe-core/playwright"));
const axe = requireFrom("axe-core") as Axe;
afterEach(cleanup);

const zero = { ok: 0, timeout: 0, rate_limited: 0, schema_error: 0, http_error: 0 };
const stats = (calls: number, p50: number | null, p95: number | null) => ({ calls, ok: calls, retries: 0, outcomes: { ...zero, ok: calls }, p50Ms: p50, p95Ms: p95 });
const BODY = { ok: true, windowHours: 24, providers: { groq: stats(30, 400, 1200), workers_ai: stats(0, null, null), lexicon: stats(10, 1, 3) }, degradedResponses: 10, totalResponses: 40 };
const fetchOf = (body: unknown, status = 200): typeof fetch => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
const RULES = { rules: { "color-contrast": { enabled: false } } };

describe("axe on /lab", () => {
  it.each(["en", "hi", "ta"] as const)("finds no violation with tiles, the helper plates and the table in %s", async (lang) => {
    const { container } = render(<I18nProvider lang={lang} showPending><LabPage fetchFn={fetchOf(BODY)} /></I18nProvider>);
    await screen.findByTestId("lab-tiles");
    expect((await axe.run(container, RULES)).violations.map((v) => `${v.id} x${v.nodes.length}`)).toEqual([]);
  });
  it("finds no violation in the error state", async () => {
    const { container } = render(<LabPage fetchFn={fetchOf({ ok: false }, 503)} />);
    await screen.findByRole("alert");
    expect((await axe.run(container, RULES)).violations).toEqual([]);
  });
});
