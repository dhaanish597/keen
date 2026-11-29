import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Announcer } from "../a11y/Announcer.tsx";
import { I18nProvider } from "../i18n/I18nProvider.tsx";
import LabPage from "./LabPage.tsx";
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const zero = { ok: 0, timeout: 0, rate_limited: 0, schema_error: 0, http_error: 0 };
const idle = { calls: 0, ok: 0, retries: 0, outcomes: zero, p50Ms: null, p95Ms: null };
const busy = { calls: 40, ok: 30, retries: 2, outcomes: { ...zero, ok: 30, timeout: 8, rate_limited: 2 }, p50Ms: 320, p95Ms: 1_900 };
const body = (over: Record<string, unknown> = {}) => ({
  ok: true, windowHours: 24, providers: { groq: busy, workers_ai: idle, lexicon: { ...idle, calls: 10, ok: 10, outcomes: { ...zero, ok: 10 }, p50Ms: 1, p95Ms: 3 } },
  degradedResponses: 10, totalResponses: 40, ...over,
});
const reply = (json: unknown, status = 200): Response => new Response(JSON.stringify(json), { status });
type Handler = () => Response | Promise<Response>;
function fetchOf(...handlers: Handler[]) {
  const queue = [...handlers];
  const fn = vi.fn(async () => (queue.shift() ?? (() => reply(body())))());
  return { fn, fetchFn: fn as unknown as typeof fetch };
}
const view = (fetchFn: typeof fetch, lang: "en" | "hi" | "ta" = "en") =>
  render(<I18nProvider lang={lang} showPending><Announcer /><LabPage fetchFn={fetchFn} /></I18nProvider>);
describe("/lab (ops-hardening 11.2, 11.3, 11.5)", () => {
  it("fetches once on mount and shows the numbers in a table with a caption and header scopes", async () => {
    const { fn, fetchFn } = fetchOf(() => reply(body()));
    view(fetchFn);
    const table = await screen.findByRole("table");
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("/api/lab", { method: "GET" });
    expect(within(table).getByText("Calls to each helper in the last 24 hours")).toBeDefined();
    const columns = within(table).getAllByRole("columnheader");
    expect(columns.length).toBe(7);
    for (const th of columns) expect(th.getAttribute("scope")).toBe("col");
    const rows = within(table).getAllByRole("rowheader");
    expect(rows.map((r) => r.textContent)).toEqual(["Groq", "Workers AI", "Word list, no model"]);
    for (const th of rows) expect(th.getAttribute("scope")).toBe("row");
  });
  it("shows the provider's numbers, dashes for what was not measured, and the share of less-help answers", async () => {
    view(fetchOf(() => reply(body())).fetchFn);
    const table = await screen.findByRole("table");
    const groq = within(within(table).getByRole("rowheader", { name: "Groq" }).closest("tr") as HTMLElement).getAllByRole("cell").map((c) => c.textContent);
    expect(groq.slice(0, 2)).toEqual(["40", "75%"]);
    expect(groq).toContain("320");
    expect(groq).toContain("1,900");
    const ai = within(within(table).getByRole("rowheader", { name: "Workers AI" }).closest("tr") as HTMLElement).getAllByRole("cell").map((c) => c.textContent);
    expect(ai).toEqual(["0", "–", "0", "–", "–", "–"]);
    expect(screen.getByText("25%")).toBeDefined();
    expect(document.body.textContent).not.toMatch(/NaN|undefined|null|Infinity/);
  });
  it("explains the fallback order and says Replay and the daily check are counted", async () => {
    view(fetchOf(() => reply(body())).fetchFn);
    await screen.findByRole("table");
    expect(screen.getByText(/Groq first/)).toBeDefined();
    expect(screen.getByText(/Workers AI/, { selector: "p" })).toBeDefined();
    expect(screen.getByText(/include Replay and the daily check/)).toBeDefined();
  });
  it("never polls: ten quiet minutes make no second request", async () => {
    vi.useFakeTimers();
    const { fn, fetchFn } = fetchOf(() => reply(body()));
    view(fetchFn);
    await act(async () => { await vi.advanceTimersByTimeAsync(600_000); });
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("asks once even when React mounts it twice (StrictMode in development)", async () => {
    const { fn, fetchFn } = fetchOf(() => reply(body()), () => reply({ ok: false, error: "x" }, 503));
    render(<StrictMode><I18nProvider lang="en" showPending><LabPage fetchFn={fetchFn} /></I18nProvider></StrictMode>);
    await screen.findByRole("table");
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("Refresh asks again once, and is disabled while the request is out", async () => {
    let release: (r: Response) => void = () => undefined;
    const second = new Promise<Response>((resolve) => { release = resolve; });
    const { fn, fetchFn } = fetchOf(() => reply(body()), () => second);
    view(fetchFn);
    await screen.findByRole("table");
    const refresh = screen.getByRole("button", { name: "Refresh" });
    fireEvent.click(refresh);
    expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(fn).toHaveBeenCalledTimes(2);
    await act(async () => { release(reply(body({ totalResponses: 80 }))); });
    expect((screen.getByRole("button", { name: "Refresh" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText("80")).toBeDefined();
  });
  it("says it is loading before the first answer", () => {
    view((() => new Promise<Response>(() => undefined)) as unknown as typeof fetch);
    expect(screen.getByText("Loading…").getAttribute("role")).toBeNull();
    expect(document.querySelectorAll('[aria-live], [role="status"], [role="log"]')).toHaveLength(1);
  });
  it("says Loading… once when Refresh starts a new load, through the one Announcer", async () => {
    let release: (r: Response) => void = () => undefined;
    const { fetchFn } = fetchOf(() => reply(body()), () => new Promise<Response>((resolve) => { release = resolve; }));
    view(fetchFn);
    await screen.findByRole("table");
    const announced = () => (document.querySelector("[data-announcer]") as HTMLElement).textContent;
    expect(announced()).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(announced()).toBe("Loading…");
    await act(async () => { release(reply(body())); });
  });
  it("shows a calm message on 429, with Refresh still available", async () => {
    const { fetchFn } = fetchOf(() => reply({ ok: false, error: "x" }, 429), () => reply(body()));
    view(fetchFn);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("This page has been opened a lot for now. Please try again in a while.");
    expect(screen.queryByRole("table")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByRole("table")).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("shows a calm message on a failure and on an answer that does not match the schema", async () => {
    const { fetchFn } = fetchOf(() => reply({ ok: false, error: "x" }, 503), () => reply({ nonsense: true }));
    view(fetchFn);
    expect((await screen.findByRole("alert")).textContent).toBe("The numbers could not be loaded. Please try again.");
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect((await screen.findByRole("alert")).textContent).toBe("The numbers could not be loaded. Please try again.");
    expect(screen.queryByRole("table")).toBeNull();
  });
  it("shows a calm message instead of a table of zeros when nothing happened in the window", async () => {
    const empty = body({ providers: { groq: idle, workers_ai: idle, lexicon: idle }, degradedResponses: 0, totalResponses: 0 });
    view(fetchOf(() => reply(empty)).fetchFn);
    expect((await screen.findByText("Nothing has been asked of the helpers in the last 24 hours.", { selector: "p" })).getAttribute("role")).toBeNull();
    expect((document.querySelector("[data-announcer]") as HTMLElement).textContent).toBe("Nothing has been asked of the helpers in the last 24 hours.");
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeDefined();
  });
  it("has one h1 inside a main landmark", async () => {
    view(fetchOf(() => reply(body())).fetchFn);
    await screen.findByRole("table");
    expect(screen.getByRole("main")).toBeDefined();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });
  it.each(["hi", "ta"] as const)("renders in %s with no raw key and no broken number", async (lang) => {
    view(fetchOf(() => reply(body())).fetchFn, lang);
    await screen.findByRole("table");
    expect(document.body.textContent).not.toMatch(/\blab\.[a-z_.]+\b|NaN|undefined|null|Infinity/);
  });
});
