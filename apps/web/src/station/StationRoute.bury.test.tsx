// The bury offer on a live station (replay-graveyard 7.1): offered after Stop listening when the call
// reached stage 3, never during the call, and never for a calmer call.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Announcer } from "../a11y/Announcer.tsx";
import { AppProviders } from "../AppProviders.tsx";
import { createSettingsStore } from "../settings/settings-store.ts";
import { StationRoute } from "./StationRoute.tsx";
import type { Recognizer, RecognizerEvent } from "./speech/recognizer.ts";
import { fakeEffects, fakeRoom, memoryStorage } from "./test/fakes.ts";

const LINES = ["Hello, this is officer Sharma from the Cyber Crime Branch.", "you must not tell anyone and do not tell your family about this call, stay on the line"];

function mount() {
  const storage = memoryStorage();
  storage.setItem("keen.setup.done", "1");
  const settings = createSettingsStore(memoryStorage());
  let emit: (event: RecognizerEvent) => void = () => undefined;
  const recognizer: Recognizer = { start: vi.fn(), stop: vi.fn(), pause: vi.fn(), resume: vi.fn() };
  const fetchFn = vi.fn(async () => new Response(JSON.stringify({ ok: true, id: "AbCdEfGhIjKl", status: "pending" }), { status: 201 }));
  render(
    <AppProviders store={settings}>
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
  return { fetchFn, say: (text: string, at: number) => act(() => emit({ type: "final", text, confidence: 1, at })) };
}
afterEach(cleanup);
const click = (name: string) => act(async () => fireEvent.click(screen.getByRole("button", { name })));

describe("StationRoute: bury this script", () => {
  it("offers it after Stop listening when the call reached stage 3, and sends only the card", async () => {
    const { say, fetchFn } = mount();
    await click("Start listening");
    say(LINES[0] ?? "", 100);
    say(LINES[1] ?? "", 200);
    expect(screen.queryByTestId("bury-offer")).toBeNull();
    await click("Stop listening");
    expect(screen.getByRole("heading", { name: "Bury this script" })).toBeTruthy();
    // The engine may have misjudged a call: the offer says "seemed to follow", never that it did (L2).
    expect(screen.getByText(/^This call seemed to follow a known scam script\./)).toBeTruthy();
    await click("Send");
    const [, init] = fetchFn.mock.calls.at(-1) as unknown as [string, RequestInit];
    expect(init.method).toBe("POST");
    expect(Object.keys(JSON.parse(init.body as string)).toSorted()).toEqual(["day", "explanation", "family", "lang", "maxStage", "source", "trail"]);
    expect(JSON.parse(init.body as string).source).toBe("live");
    expect(screen.getByText("Sent for review.", { ignore: "[data-announcer]" })).toBeTruthy();
    expect(document.querySelector("[data-announcer]")?.textContent).toBe("Sent for review.");
    expect(document.querySelectorAll('[role="status"], [aria-live="polite"]')).toHaveLength(1);
  });

  it("offers nothing for a call that stayed below stage 3", async () => {
    const { say } = mount();
    await click("Start listening");
    say(LINES[0] ?? "", 100);
    await click("Stop listening");
    expect(screen.queryByTestId("bury-offer")).toBeNull();
  });

  it("drops an old offer when the next call starts", async () => {
    const { say } = mount();
    await click("Start listening");
    say(LINES[0] ?? "", 100);
    say(LINES[1] ?? "", 200);
    await click("Stop listening");
    expect(screen.getByTestId("bury-offer")).toBeTruthy();
    await click("Done"); // the toll ticket is shown first (calm-accessibility R1.3)
    await click("Start listening");
    expect(screen.queryByTestId("bury-offer")).toBeNull();
  });
});
