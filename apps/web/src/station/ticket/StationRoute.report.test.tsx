// The toll ticket on the live station (calm-accessibility R1.3): after Stop listening, true facts and one action.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Announcer } from "../../a11y/Announcer.tsx";
import { AppProviders } from "../../AppProviders.tsx";
import { createSettingsStore } from "../../settings/settings-store.ts";
import { StationRoute } from "../StationRoute.tsx";
import type { Recognizer, RecognizerEvent } from "../speech/recognizer.ts";
import { fakeEffects, fakeRoom, memoryStorage } from "../test/fakes.ts";
const LINES = ["Hello, this is officer Sharma from the Cyber Crime Branch.", "you must not tell anyone and do not tell your family about this call, stay on the line"];
function mount() {
  const storage = memoryStorage();
  storage.setItem("keen.setup.done", "1");
  let emit: (event: RecognizerEvent) => void = () => undefined;
  const recognizer: Recognizer = { start: vi.fn(), stop: vi.fn(), pause: vi.fn(), resume: vi.fn() };
  const fetchFn = vi.fn(async () => new Response(JSON.stringify({ ok: true, id: "AbCdEfGhIjKl", status: "pending" }), { status: 201 }));
  render(
    <AppProviders store={createSettingsStore(memoryStorage())}>
      <Announcer />
      <StationRoute
        storage={storage}
        options={{
          room: fakeRoom(), fetchFn: fetchFn as unknown as typeof fetch, effects: fakeEffects(), privateStore: null,
          deps: { unlockAudio: async () => null, createWakeLock: () => ({ hold: async () => undefined, release: async () => undefined }) },
          recognizer: (onEvent) => ((emit = onEvent), recognizer),
        }}
      />
    </AppProviders>,
  );
  return { say: (text: string, at: number) => act(() => emit({ type: "final", text, confidence: 1, at })) };
}
afterEach(cleanup);
const click = (name: string) => act(async () => fireEvent.click(screen.getByRole("button", { name })));
describe("StationRoute: the toll ticket", () => {
  it("shows no ticket during a call, then the highest stage and true facts after Stop listening", async () => {
    const { say } = mount();
    await click("Start listening");
    say(LINES[0] ?? "", 100);
    say(LINES[1] ?? "", 200);
    expect(screen.queryByTestId("report-stage")).toBeNull();
    await click("Stop listening");
    expect(screen.getByTestId("report-stage").textContent).toMatch(/Step [3-5] of 5/);
    expect(screen.getByTestId("report-family").textContent).toContain("No family alert was sent");
    expect(screen.getByTestId("report-keen")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Start listening" })).toBeNull();
    expect(document.body.textContent).not.toContain("officer Sharma");
  });
  it("Done returns to the station, ready for a new call", async () => {
    const { say } = mount();
    await click("Start listening");
    say(LINES[0] ?? "", 100);
    await click("Stop listening");
    await click("Done");
    expect(screen.queryByTestId("report-stage")).toBeNull();
    expect(screen.getByRole("button", { name: "Start listening" })).toBeDefined();
  });
  it("starts a new report for the next call", async () => {
    const { say } = mount();
    await click("Start listening");
    say(LINES[0] ?? "", 100);
    await click("Stop listening");
    await click("Done");
    await click("Start listening");
    await click("Stop listening");
    expect(screen.getByTestId("report-stage").textContent).toContain("Nothing worrying heard yet");
  });
});
