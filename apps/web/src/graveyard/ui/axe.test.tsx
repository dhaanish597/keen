// Structural accessibility check with axe-core (replay-graveyard 10.3). jsdom has no layout, so the
// colour-contrast rule cannot run here: contrast is covered by the token ratios (paper on ink is above
// 16:1) and by the Playwright + axe sweep in tests/e2e at 360 px (task 7.4).
import { cleanup, render, screen } from "@testing-library/react";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import GraveyardPage from "./GraveyardPage.tsx";

type Axe = { run: (node: Element, options: object) => Promise<{ violations: { id: string; nodes: unknown[] }[] }> };
// axe-core is a dependency of @axe-core/playwright at the repo root, so no dependency is added here.
const requireFrom = createRequire(createRequire(import.meta.url).resolve("@axe-core/playwright"));
const axe = requireFrom("axe-core") as Axe;
afterEach(cleanup);

const row = (n: number, over: Record<string, unknown> = {}) => ({
  id: `row${String(n).padStart(9, "0")}`, status: "approved", family: "digital_arrest", maxStage: 5, trail: [1, 3, 4, 5],
  explanation: ["explain.combo.authority_payment", "explain.signal.isolation_demand"], lang: "en", day: "2026-11-29",
  source: "replay", approvedDay: "2026-11-30", ...over,
});
const fetchOf = (body: unknown): typeof fetch => (async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;
const RULES = { rules: { "color-contrast": { enabled: false } } };

describe("axe on /graveyard", () => {
  it.each(["en", "hi", "ta"] as const)("finds no violation with cards, a list and a Show more button in %s", async (lang) => {
    const body = { ok: true, tombstones: [row(1), row(2, { family: "unknown", source: "live", trail: [3], maxStage: 3 })], nextCursor: "2026-11-30.row000000002" };
    const { container } = render(<I18nProvider lang={lang} showPending><GraveyardPage fetchFn={fetchOf(body)} /></I18nProvider>);
    await screen.findAllByRole("article");
    const result = await axe.run(container, RULES);
    expect(result.violations.map((v) => `${v.id} x${v.nodes.length}`)).toEqual([]);
  });
  it("finds no violation in the empty state and the error state", async () => {
    const empty = render(<GraveyardPage fetchFn={fetchOf({ ok: true, tombstones: [], nextCursor: null })} />);
    await screen.findByText(/No scripts have been added yet/);
    expect((await axe.run(empty.container, RULES)).violations).toEqual([]);
    cleanup();
    const failed = render(<GraveyardPage fetchFn={(async () => new Response("{}", { status: 500 })) as unknown as typeof fetch} />);
    await screen.findByRole("alert");
    expect((await axe.run(failed.container, RULES)).violations).toEqual([]);
  });
});
