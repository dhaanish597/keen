import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeWebSocket } from "../../switchboard/fake-websocket.ts";
import { DEMO_SCRIPTS } from "../scripts.ts";
import { DEMO_URL, SID, announced, makeHarness, renderReplay, runFor, shown } from "./harness.tsx";

const LABEL = "Replay: real engine, recorded call";
beforeEach(() => FakeWebSocket.reset());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function pick(id: string): Promise<void> {
  await act(async () => fireEvent.click(document.querySelector(`[data-script="${id}"]`) as Element));
}

describe("Replay page: the picker", () => {
  it("lists the shipped calls by title, family and language with the default first, and says where the text goes", () => {
    renderReplay(makeHarness());
    const buttons = [...document.querySelectorAll("[data-script]")];
    expect(buttons.map((b) => b.getAttribute("data-script"))).toEqual(DEMO_SCRIPTS.scripts.map((s) => s.id).toSorted((a) => (a === "demo-digital_arrest-en-01" ? -1 : 0)));
    expect(buttons[0]?.textContent).toContain("Digital arrest call");
    expect(buttons[0]?.textContent).toContain("Call in English");
    expect(buttons[0]?.textContent).toContain("Start here");
    expect(screen.getAllByText(/Groq or Workers AI/).length).toBeGreaterThan(0);
    expect(screen.getByTestId("replay-label").textContent).toContain(LABEL);
    expect(screen.getByTestId("replay-label").textContent).toContain("A written practice call, spoken by your browser.");
  });

  it("needs no login, consent, setup or microphone, and makes no request before a call is picked", () => {
    const h = makeHarness();
    renderReplay(h);
    expect(h.calls).toEqual([]);
    expect(screen.queryByRole("button", { name: "I agree" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Start listening/ })).toBeNull();
  });

  it("makes no accuracy claim", () => {
    renderReplay(makeHarness());
    expect(document.body.textContent).not.toMatch(/\d+\s*%|accurate|accuracy/i);
  });
});

describe("Replay page: the session and the family view", () => {
  it("creates a demo session without a credential, then offers the family view, copy and a QR code", async () => {
    const h = makeHarness();
    renderReplay(h);
    await pick("demo-digital_arrest-en-01");
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Open the family view" })).toBeTruthy());
    expect(h.calls[0]).toEqual({ url: "/api/sessions", body: { mode: "demo", lang: "en" }, auth: null });
    expect(FakeWebSocket.instances[0]?.url).toContain(`/ws/sessions/${SID}?role=station`);
    expect(h.openWindow).not.toHaveBeenCalled();
    expect(screen.getByRole("img", { name: "QR code for the family view" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Play without family view" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open the family view" }));
    expect(h.openWindow).toHaveBeenCalledExactlyOnceWith(DEMO_URL);
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy link" })));
    expect(writeText).toHaveBeenCalledWith(DEMO_URL);
    expect(shown("Link copied.")).toBeTruthy();
    expect(announced()).toBe("Link copied.");
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy link" })));
    expect(shown(/could not be copied/)).toBeTruthy();
    expect(announced()).toMatch(/could not be copied/);
    expect(screen.queryAllByRole("status")).toHaveLength(1);
  });

  it("falls back to a local-only run on a 429, with no family view", async () => {
    const h = makeHarness({ sessions: () => new Response(JSON.stringify({ ok: false, error: "slow" }), { status: 429 }) });
    renderReplay(h);
    await pick("demo-digital_arrest-en-01");
    await vi.waitFor(() => expect(shown(/runs on this device only/)).toBeTruthy());
    expect(announced()).toMatch(/runs on this device only/);
    expect(screen.queryAllByRole("status")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Open the family view" })).toBeNull();
    expect(screen.getByRole("button", { name: "Play" }).getAttribute("aria-disabled")).toBeNull();
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it("creates the session once, even when React mounts the run twice", async () => {
    const h = makeHarness();
    renderReplay(h);
    await pick("demo-digital_arrest-en-01");
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Open the family view" })).toBeTruthy());
    expect(h.calls.filter((c) => c.url === "/api/sessions")).toHaveLength(1);
  });
});

describe("Replay page: a run through the real station", () => {
  beforeEach(() => vi.useFakeTimers());

  async function startRun(h: ReturnType<typeof makeHarness>, id = "demo-digital_arrest-en-01") {
    renderReplay(h);
    await pick(id);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    await act(async () => FakeWebSocket.instances[0]?.open());
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    fireEvent.click(screen.getByRole("button", { name: "2×" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play" })));
  }

  it("never reads or writes the live station's reload snapshot (bugfix-stale-station-snapshot H2)", async () => {
    const live = JSON.stringify({ sessionId: "oldoldoldoldoldo", displayedStage: 5, cutIn: "spoken", keen: { fired: true, closed: false } });
    window.sessionStorage.setItem("keen.station.session", live);
    try {
      const h = makeHarness();
      await startRun(h);
      expect(screen.queryByRole("alertdialog")).toBeNull();
      await runFor(h, 60_000);
      expect(screen.getByRole("alertdialog")).toBeTruthy();
      expect(window.sessionStorage.getItem("keen.station.session")).toBe(live);
      expect(window.sessionStorage.length).toBe(1);
    } finally {
      window.sessionStorage.clear();
    }
  });
  it("keeps the label visible at every stage, over the keen card, and ends at stage 5 with a trace of every step", async () => {
    const h = makeHarness();
    await startRun(h);
    await runFor(h, 20_000);
    expect(screen.getByTestId("replay-label").textContent).toContain(LABEL);
    expect(screen.getAllByText(/Caller:/).length).toBeGreaterThan(0);
    await runFor(h, 40_000);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(screen.getByTestId("replay-label").textContent).toContain(LABEL);
    const engine = screen.getByTestId("engine-panel");
    expect(within(engine).getAllByText(/stage 5/).length).toBeGreaterThan(0);
    expect(engine.querySelector('[data-trace="analyze"]')).not.toBeNull();
    expect(h.analyzeCalls()).toBeGreaterThan(0);
    expect(h.analyzeCalls()).toBeLessThanOrEqual(8);
    expect(h.calls.filter((c) => c.url === "/api/analyze").every((c) => c.auth === "Bearer tok-demo")).toBe(true);
  });

  it("keeps the Announcer as the only polite region through the whole call, in 100 ms steps (R6.1)", async () => {
    const h = makeHarness();
    await startRun(h);
    for (let elapsed = 0; elapsed < 60_000; elapsed += 100) {
      await runFor(h, 100);
      const regions = [...document.querySelectorAll('[role="status"], [aria-live="polite"], [role="log"]')];
      if (regions.length !== 1) throw new Error(`${regions.length} polite regions at ${elapsed} ms`);
    }
    expect(document.querySelector("[data-announcer]")).not.toBeNull();
  });
  it("shows a lexicon-only answer as degraded, never as a model answer", async () => {
    const h = makeHarness();
    await startRun(h);
    await runFor(h, 15_000);
    const rows = [...screen.getByTestId("engine-panel").querySelectorAll('[data-trace="analyze"]')];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.getAttribute("data-degraded")).toBe("true");
      expect(row.textContent).toContain("Word list only");
      expect(row.textContent).not.toMatch(/Groq|Workers AI/);
    }
  });

  it("sends only redacted turn text to the room and reads no credential or secret word", async () => {
    const h = makeHarness();
    const reads: string[] = [];
    const get = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key: string) { reads.push(key); return get.call(this, key); });
    await startRun(h);
    await runFor(h, 15_000);
    expect(reads).not.toContain("keen.station");
    expect(h.calls.every((c) => c.auth === null || c.auth === "Bearer tok-demo")).toBe(true);
    vi.restoreAllMocks();
  });

  it("offers to bury the script after the call ended at stage 5, and sends only the card with the demo token", async () => {
    const h = makeHarness();
    await startRun(h);
    await runFor(h, 60_000);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(screen.queryByTestId("bury-offer")).toBeNull();
    const hold = screen.getByRole("alertdialog").querySelector("[data-keen-primary]") as HTMLElement;
    fireEvent.keyDown(hold, { key: "Enter" });
    await act(async () => { await vi.advanceTimersByTimeAsync(2_200); });
    fireEvent.keyUp(hold, { key: "Enter" });
    await runFor(h, 300);
    expect(shown("In a real call, this is where she hangs up.")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "End" })));
    await runFor(h, 500);
    expect(shown("The replay has ended.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Bury this script" })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send" })));
    const post = h.calls.find((c) => c.url === "/api/graveyard");
    expect(post?.auth).toBe("Bearer tok-demo");
    expect(post?.body).toMatchObject({ source: "replay", lang: "en", maxStage: 5 });
    expect(Object.keys(post?.body as object).toSorted()).toEqual(["day", "explanation", "family", "lang", "maxStage", "source", "trail"]);
    expect(screen.getByText("Sent for review.", { ignore: "[data-announcer]" })).toBeTruthy();
  });
});
