import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppProviders } from "../AppProviders.tsx";
import { createMemoryPrivateStore, type Secret } from "../private/store.ts";
import { SecretWordSettings } from "./SecretWordSettings.tsx";

async function mount(secret: Secret) {
  const store = createMemoryPrivateStore();
  await store.putSecret(secret);
  render(
    <AppProviders>
      <SecretWordSettings store={store} />
    </AppProviders>,
  );
  await act(async () => void (await vi.advanceTimersByTimeAsync(0)));
  return store;
}
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("SecretWordSettings (the-keen 6.4)", () => {
  it("shows every stored spelling during the hold, and none before it", async () => {
    await mount({ has: true, word: "neelam", hindi: "नीलम", tamil: "நீலம்" });
    expect(screen.queryByText("नीलम")).toBeNull();
    fireEvent.pointerDown(screen.getByRole("button", { name: /Hold for 2 seconds/ }));
    await advance(2_100);
    for (const spelling of ["neelam", "नीलम", "நீலம்"]) expect(screen.getByText(spelling)).toBeDefined();
  });
  it("hides the word until it is held for 2 seconds, and hides it again on release", async () => {
    await mount({ has: true, word: "Neelam" });
    expect(screen.queryByText("Neelam")).toBeNull();
    const reveal = screen.getByRole("button", { name: /Hold for 2 seconds/ });
    fireEvent.pointerDown(reveal);
    await advance(1_900);
    expect(screen.queryByText("Neelam")).toBeNull();
    await advance(200);
    expect(screen.getByText("Neelam")).toBeDefined();
    fireEvent.pointerUp(screen.getByRole("button", { name: /Hold for 2 seconds/ }));
    expect(screen.queryByText("Neelam")).toBeNull();
  });
  it("can be revealed again by a second hold", async () => {
    await mount({ has: true, word: "Neelam" });
    for (let round = 0; round < 2; round += 1) {
      fireEvent.pointerDown(screen.getByRole("button", { name: /Hold for 2 seconds/ }));
      await advance(2_100);
      expect(screen.getByText("Neelam")).toBeDefined();
      fireEvent.pointerUp(screen.getByRole("button", { name: /Hold for 2 seconds/ }));
      expect(screen.queryByText("Neelam")).toBeNull();
    }
  });
  it("a released or lost hold before 2 s shows nothing", async () => {
    await mount({ has: true, word: "Neelam" });
    fireEvent.pointerDown(screen.getByRole("button", { name: /Hold for 2 seconds/ }));
    await advance(1_000);
    fireEvent.pointerLeave(screen.getByRole("button", { name: /Hold for 2 seconds/ }));
    await advance(5_000);
    expect(screen.queryByText("Neelam")).toBeNull();
  });
  it("deletes the word", async () => {
    const store = await mount({ has: true, word: "Neelam" });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Delete the word" })));
    expect(await store.getSecret()).toEqual({ has: false, word: null });
    expect(screen.getByText("No secret word is saved.")).toBeDefined();
  });
  it("says a word exists without a reveal when it was never typed here", async () => {
    await mount({ has: true, word: null });
    expect(screen.getByText("A secret word exists. It was not typed here.")).toBeDefined();
    expect(screen.queryByRole("button", { name: /Hold for 2 seconds/ })).toBeNull();
  });
  it("says so when no word is saved, and offers no delete", async () => {
    await mount({ has: false, word: null });
    expect(screen.getByText("No secret word is saved.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Delete the word" })).toBeNull();
  });
});
