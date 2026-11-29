import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeWebSocket } from "../../switchboard/fake-websocket.ts";
import { announced, makeHarness, renderReplay, runFor, shown, type Harness } from "./harness.tsx";

beforeEach(() => {
  FakeWebSocket.reset();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const callerLines = (): number => document.querySelectorAll("[data-speaker]").length;
const button = (name: string | RegExp) => screen.getByRole("button", { name });

async function begin(h: Harness, speed: "1×" | "2×" = "2×"): Promise<void> {
  renderReplay(h);
  await act(async () => fireEvent.click(document.querySelector('[data-script="demo-digital_arrest-en-01"]') as Element));
  await act(async () => { await vi.advanceTimersByTimeAsync(10); });
  await act(async () => FakeWebSocket.instances[0]?.open());
  await act(async () => { await vi.advanceTimersByTimeAsync(10); });
  fireEvent.click(button(speed));
  await act(async () => fireEvent.click(button("Play")));
}

describe("Replay controls", () => {
  it("starts at 1x and offers 2x, each at least 56 px (the plate buttons are 64)", async () => {
    renderReplay(makeHarness());
    await act(async () => fireEvent.click(document.querySelector('[data-script="demo-digital_arrest-en-01"]') as Element));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(button("1×").getAttribute("aria-pressed")).toBe("true");
    expect(button("2×").getAttribute("aria-pressed")).toBe("false");
    for (const name of ["1×", "2×", "Play"]) expect(Number.parseInt(button(name).style.minHeight, 10)).toBeGreaterThanOrEqual(56);
  });

  it("keeps Play unavailable until the station socket is open, then enables it", async () => {
    renderReplay(makeHarness());
    await act(async () => fireEvent.click(document.querySelector('[data-script="demo-digital_arrest-en-01"]') as Element));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(button("Play").getAttribute("aria-disabled")).toBe("true");
    await act(async () => FakeWebSocket.instances[0]?.open());
    expect(button("Play").getAttribute("aria-disabled")).toBeNull();
  });

  it("Pause holds the call and Play goes on from the same place", async () => {
    const h = makeHarness();
    await begin(h);
    await runFor(h, 12_000);
    const before = callerLines();
    expect(before).toBeGreaterThan(0);
    await act(async () => fireEvent.click(button("Pause")));
    await runFor(h, 30_000);
    expect(callerLines()).toBe(before);
    await act(async () => fireEvent.click(button("Play")));
    await runFor(h, 12_000);
    expect(callerLines()).toBeGreaterThan(before);
  });

  it("End stops the call, closes the room and shows the ended state", async () => {
    const h = makeHarness();
    await begin(h);
    await runFor(h, 6_000);
    await act(async () => fireEvent.click(button("End")));
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(announced(), "said once, when the run ends").toBe("The replay has ended.");
    await runFor(h, 1_500);
    expect(announced(), "and cleared, not repeated").toBe("");
    expect(shown("The replay has ended.")).toBeTruthy();
    expect(screen.queryAllByRole("status")).toHaveLength(1);
    expect(FakeWebSocket.instances[0]?.closedWith).toBe(1000);
    expect(JSON.stringify(FakeWebSocket.instances[0]?.sent.map((s) => JSON.parse(s).type))).toContain("end_session");
    const lines = callerLines();
    await runFor(h, 30_000);
    expect(callerLines()).toBe(lines);
  });

  it("waits while the station speaks, and goes on when it has finished", async () => {
    const h = makeHarness();
    await begin(h);
    // Run until the station starts a line (the cut-in), without finishing it.
    for (let i = 0; i < 400 && h.fx.spoken.length === 0; i += 1) await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(h.fx.spoken.length).toBeGreaterThan(0);
    const during = callerLines();
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(callerLines()).toBe(during);
    await runFor(h, 15_000);
    expect(callerLines()).toBeGreaterThan(during);
  });

  it("pauses at the hang-up prompt and offers Continue or End once it is closed, with the real-call line", async () => {
    const h = makeHarness();
    await begin(h);
    await runFor(h, 8_000);
    await act(async () => FakeWebSocket.instances[0]?.receive({ type: "hangup_request", id: "r1" }));
    await runFor(h, 500);
    const prompt = screen.getByRole("alertdialog");
    const frozen = callerLines();
    await runFor(h, 20_000);
    expect(callerLines()).toBe(frozen);
    expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
    expect(screen.getByTestId("replay-label").textContent).toContain("Replay: real engine");
    const hold = prompt.querySelector("button") as HTMLElement;
    fireEvent.keyDown(hold, { key: "Enter" });
    await act(async () => { await vi.advanceTimersByTimeAsync(2_200); });
    fireEvent.keyUp(hold, { key: "Enter" });
    await runFor(h, 500);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(shown("In a real call, this is where she hangs up.")).toBeTruthy();
    expect(announced()).toBe("In a real call, this is where she hangs up.");
    expect(screen.queryAllByRole("status")).toHaveLength(1);
    await runFor(h, 20_000);
    expect(callerLines()).toBe(frozen);
    await act(async () => fireEvent.click(button("Continue")));
    await runFor(h, 20_000);
    expect(callerLines()).toBeGreaterThan(frozen);
  });

  it("asks the model at most 8 times in a run", async () => {
    const h = makeHarness();
    await begin(h);
    await runFor(h, 60_000);
    expect(h.analyzeCalls()).toBeLessThanOrEqual(8);
    expect(h.analyzeCalls()).toBeGreaterThan(0);
  });
});
