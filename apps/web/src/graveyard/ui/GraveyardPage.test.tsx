import type { GraveyardPage as Page } from "@keen/engine";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Announcer } from "../../a11y/Announcer.tsx";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import GraveyardPage from "./GraveyardPage.tsx";

afterEach(cleanup);
const row = (n: number, over: Record<string, unknown> = {}) => ({
  id: `row${String(n).padStart(9, "0")}`, status: "approved" as const, family: "bank_kyc" as const, maxStage: 5 as const,
  trail: [1, 3, 5] as const, explanation: ["explain.signal.payment_demand"] as const, lang: "en" as const,
  day: "2026-11-29", source: "live" as const, approvedDay: "2026-11-30", ...over,
});
const page = (rows: ReturnType<typeof row>[], nextCursor: string | null = null): Page => ({ ok: true, tombstones: rows, nextCursor } as unknown as Page);
const reply = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
type Handler = (url: string) => Response | Promise<Response>;
const fetchOf = (...handlers: Handler[]) => {
  const queue = [...handlers];
  const fn = vi.fn(async (url: string) => (queue.shift() ?? (() => reply(page([]))))(url));
  return { fn, fetchFn: fn as unknown as typeof fetch };
};

describe("/graveyard (replay-graveyard 10.2, 10.3)", () => {
  it("shows a status while loading, then one card per tombstone, in the order the server gave", async () => {
    const { fetchFn } = fetchOf(() => reply(page([row(2, { family: "tech_support" }), row(1)])));
    render(<><Announcer /><GraveyardPage fetchFn={fetchFn} /></>);
    expect(screen.getByText("Loading…", { ignore: "[data-announcer]" })).toBeTruthy();
    const cards = await screen.findAllByRole("article");
    expect(cards.map((c) => within(c).getByRole("heading", { level: 2 }).textContent)).toEqual(["Tech support", "Bank KYC"]);
    expect(screen.queryByText("Loading…")).toBeNull();
    expect(screen.getAllByRole("status")).toHaveLength(1); // the Announcer only
  });
  it("has a page title as the one h1 and the intro line, in a main landmark", async () => {
    const { fetchFn } = fetchOf(() => reply(page([row(1)])));
    render(<GraveyardPage fetchFn={fetchFn} />);
    await screen.findByRole("article");
    expect(screen.getByRole("main")).toBeDefined();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Scripts Keen has caught");
    expect(screen.getByText(/A card holds no words from the call/)).toBeDefined();
  });
  it("needs no login, consent or microphone: it asks the server for the list and nothing else", async () => {
    const { fn, fetchFn } = fetchOf(() => reply(page([])));
    render(<GraveyardPage fetchFn={fetchFn} />);
    await screen.findByText("No scripts have been added yet. When one is, it will appear here.");
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("/api/graveyard", { method: "GET" });
  });
  it("shows the empty state, with no Show more", async () => {
    const { fetchFn } = fetchOf(() => reply(page([])));
    render(<GraveyardPage fetchFn={fetchFn} />);
    expect(await screen.findByText(/No scripts have been added yet/)).toBeDefined();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("article")).toBeNull();
  });
  it("keeps the redaction note visible as its own short line, with a picto", async () => {
    const { fetchFn } = fetchOf(() => reply(page([row(1)])));
    render(<GraveyardPage fetchFn={fetchFn} />);
    await screen.findByRole("article");
    const note = screen.getByText("A card holds no words from the call.");
    expect(note.closest("p")?.querySelector("svg")).not.toBeNull();
    expect(screen.getByText("Each card is a call that followed a known script.")).toBeDefined();
  });
  it("draws the empty rack in the empty state, and a filled rack beside the title when there are cards", async () => {
    const empty = fetchOf(() => reply(page([])));
    const first = render(<GraveyardPage fetchFn={empty.fetchFn} />);
    await screen.findByText(/No scripts have been added yet/);
    expect(first.container.querySelector('svg[data-filled="0"]')).not.toBeNull();
    cleanup();
    const some = fetchOf(() => reply(page([row(1), row(2)])));
    const second = render(<GraveyardPage fetchFn={some.fetchFn} />);
    await screen.findAllByRole("article");
    expect(second.container.querySelector('svg[data-filled="2"]')).not.toBeNull();
  });
  it("lays the cards out in one column on a phone and more on wider screens", async () => {
    const { fetchFn } = fetchOf(() => reply(page([row(1), row(2), row(3)])));
    render(<GraveyardPage fetchFn={fetchFn} />);
    const list = (await screen.findAllByRole("article"))[0]?.closest("ul") as HTMLElement;
    expect(list.className).toContain("grid-cols-1");
    expect(list.className).toContain("md:grid-cols-2");
    expect(list.className).toContain("xl:grid-cols-3");
  });
  it("shows a calm error with a retry that loads the list", async () => {
    const { fn, fetchFn } = fetchOf(() => reply({ ok: false, error: "x" }, 500), () => reply(page([row(1)])));
    render(<GraveyardPage fetchFn={fetchFn} />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("The list could not be loaded. Please try again.");
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("article")).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it("treats a network failure and a malformed answer as the same calm error", async () => {
    const { fetchFn } = fetchOf(() => { throw new Error("offline"); });
    render(<GraveyardPage fetchFn={fetchFn} />);
    expect((await screen.findByRole("alert")).textContent).toContain("could not be loaded");
    cleanup();
    const bad = fetchOf(() => reply({ ok: true, tombstones: [{ id: "x" }], nextCursor: null }));
    render(<GraveyardPage fetchFn={bad.fetchFn} />);
    expect((await screen.findByRole("alert")).textContent).toContain("could not be loaded");
  });
  it("pages with Show more, passes the cursor, appends, and drops a row it already has", async () => {
    const { fn, fetchFn } = fetchOf(
      () => reply(page([row(3), row(2)], "2026-11-30.row000000002")),
      () => reply(page([row(2), row(1)], null)),
    );
    render(<GraveyardPage fetchFn={fetchFn} />);
    await screen.findAllByRole("article");
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(3));
    expect(fn.mock.calls[1]?.[0]).toBe("/api/graveyard?cursor=2026-11-30.row000000002");
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });
  it("keeps the cards it has when a later page fails, and offers Try again for that page", async () => {
    const { fn, fetchFn } = fetchOf(
      () => reply(page([row(2)], "2026-11-30.row000000002")),
      () => reply({ ok: false }, 500),
      () => reply(page([row(1)])),
    );
    render(<GraveyardPage fetchFn={fetchFn} />);
    await screen.findByRole("article");
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    const alert = await screen.findByRole("alert");
    expect(screen.getAllByRole("article")).toHaveLength(1);
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(2));
    expect(fn.mock.calls[2]?.[0]).toBe("/api/graveyard?cursor=2026-11-30.row000000002");
  });
  it("disables Show more while a page is loading, so a double tap asks once", async () => {
    let release: (r: Response) => void = () => undefined;
    const gate = new Promise<Response>((resolve) => { release = resolve; });
    const { fn, fetchFn } = fetchOf(() => reply(page([row(2)], "2026-11-30.row000000002")), () => gate);
    render(<GraveyardPage fetchFn={fetchFn} />);
    await screen.findByRole("article");
    const more = screen.getByRole("button", { name: "Show more" });
    fireEvent.click(more);
    fireEvent.click(more);
    expect(fn).toHaveBeenCalledTimes(2);
    await act(async () => release(reply(page([row(1)]))));
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(2));
  });
  it("gives every button a touch target of at least 56 px (64 px plates)", async () => {
    const { fetchFn } = fetchOf(() => reply(page([row(1)], "2026-11-30.row000000001")));
    render(<GraveyardPage fetchFn={fetchFn} />);
    await screen.findByRole("article");
    expect(Number.parseInt(screen.getByRole("button", { name: "Show more" }).style.minHeight, 10)).toBeGreaterThanOrEqual(56);
  });
  it("renders in the viewer's language", async () => {
    const { fetchFn } = fetchOf(() => reply(page([row(1, { source: "replay" })])));
    render(<I18nProvider lang="hi" showPending><GraveyardPage fetchFn={fetchFn} /></I18nProvider>);
    await screen.findByRole("article");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Keen ने जो स्क्रिप्ट पकड़ी हैं");
    expect(screen.getByText("रीप्ले से")).toBeDefined();
  });
  it("does not update state after it is removed", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let release: (r: Response) => void = () => undefined;
    const gate = new Promise<Response>((resolve) => { release = resolve; });
    const { fetchFn } = fetchOf(() => gate);
    const { unmount } = render(<GraveyardPage fetchFn={fetchFn} />);
    unmount();
    await act(async () => release(reply(page([row(1)]))));
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });
});
