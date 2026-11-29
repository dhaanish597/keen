import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppProviders } from "../AppProviders.tsx";
import { PrivateStoreError, createMemoryPrivateStore, createUnavailablePrivateStore, type PrivateStore } from "../private/store.ts";
import { SecretWordStep, type SecretWordStepProps } from "./SecretWordStep.tsx";

function setup(over: Partial<SecretWordStepProps> = {}, store: PrivateStore = createMemoryPrivateStore()) {
  const props: SecretWordStepProps = { store: { store, available: true }, onNext: vi.fn(), onSkip: vi.fn(), ...over };
  render(
    <AppProviders>
      <SecretWordStep {...props} />
    </AppProviders>,
  );
  return { props, store };
}
const click = async (name: string | RegExp) => {
  await act(async () => void fireEvent.click(screen.getByRole("button", { name })));
};
const type = (value: string) => fireEvent.change(screen.getByLabelText(/The word/), { target: { value } });
afterEach(cleanup);

describe("SecretWordStep (the-keen R6)", () => {
  it("asks about a secret word, says what is hidden and what is not promised, and can be skipped", () => {
    setup();
    expect(screen.getByRole("heading", { level: 1, name: "A secret word" })).toBeDefined();
    expect(screen.getByText(/Keen never says it aloud/)).toBeDefined();
    expect(screen.getByText(/can miss the word/)).toBeDefined();
    expect(screen.queryByText(/never sends it anywhere/)).toBeNull();
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeDefined();
  });
  it("stores a typed word (1 to 32 characters) in the private store only, then moves on", async () => {
    const { store, props } = setup();
    type("  Neelam ");
    await click("Save the word");
    expect(await store.getSecret()).toEqual({ has: true, word: "Neelam" });
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });
  it("accepts exactly 32 characters, in Devanagari or Tamil too", async () => {
    const { store } = setup();
    type("நீலம்");
    await click("Save the word");
    expect(await store.getSecret()).toEqual({ has: true, word: "நீலம்" });
    type("x".repeat(32));
    await click("Save the word");
    expect((await store.getSecret()).word).toBe("x".repeat(32));
  });
  it("rejects an empty or too long word, and stores nothing", async () => {
    const { store } = setup();
    await click("Save the word");
    expect(screen.getByRole("alert").textContent).toBe("Please type a word.");
    type("x".repeat(33));
    await click("Save the word");
    expect(screen.getByRole("alert").textContent).toBe("Please keep it to 32 characters or fewer.");
    expect(await store.getSecret()).toEqual({ has: false, word: null });
  });
  it("limits the field to 32 characters and does not show the word as plain text", () => {
    setup();
    const field = screen.getByLabelText(/The word/);
    expect(field.getAttribute("maxlength")).toBe("32");
    expect(field.className).toContain("station-secret-input");
    expect(field.getAttribute("autocomplete")).toBe("off");
  });
  it("'we have one but won't type it' stores has:true and no word", async () => {
    const { store, props } = setup();
    await click("We have one, but I won't type it here");
    expect(await store.getSecret()).toEqual({ has: true, word: null });
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });
  it("'we don't have one' stores nothing and moves on", async () => {
    const { store, props } = setup();
    await click("We don't have one");
    expect(await store.getSecret()).toEqual({ has: false, word: null });
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });
  it("never writes the word to localStorage or sessionStorage, and never echoes it on screen after saving", async () => {
    const { props } = setup();
    type("Neelam");
    await click("Save the word");
    expect(props.onNext).toHaveBeenCalled();
    expect(JSON.stringify({ ...window.localStorage })).not.toContain("Neelam");
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain("Neelam");
    expect(document.body.textContent).not.toContain("Neelam");
  });
  it("says calmly when it cannot keep the word, and stays on the step", async () => {
    const { props } = setup({ store: { store: createUnavailablePrivateStore(), available: false } });
    expect(screen.getByRole("alert").textContent).toMatch(/cannot keep it on this device/);
    expect(screen.queryByRole("button", { name: "Save the word" })).toBeNull();
    expect(props.onNext).not.toHaveBeenCalled();
  });
  it("shows the full-store message when saving fails for lack of room", async () => {
    const full: PrivateStore = {
      ...createMemoryPrivateStore(),
      putSecret: async () => {
        throw new PrivateStoreError("quota", "full");
      },
    };
    const { props } = setup({}, full);
    type("Neelam");
    await click("Save the word");
    expect(screen.getByRole("alert").textContent).toMatch(/no room left/);
    expect(props.onNext).not.toHaveBeenCalled();
  });
  it("stores up to three spellings: as typed, in Hindi and in Tamil, in the same record", async () => {
    const { store } = setup();
    type("neelam");
    fireEvent.change(screen.getByLabelText(/written in Hindi/), { target: { value: " नीलम " } });
    fireEvent.change(screen.getByLabelText(/written in Tamil/), { target: { value: "நீலம்" } });
    await click("Save the word");
    expect(await store.getSecret()).toEqual({ has: true, word: "neelam", hindi: "नीलम", tamil: "நீலம்" });
  });
  it("leaves the Hindi and Tamil spellings out when they are blank", async () => {
    const { store } = setup();
    type("neelam");
    fireEvent.change(screen.getByLabelText(/written in Hindi/), { target: { value: "   " } });
    await click("Save the word");
    expect(await store.getSecret()).toEqual({ has: true, word: "neelam" });
  });
  it("rejects a Hindi or Tamil spelling that is too long, and stores nothing", async () => {
    const { store } = setup();
    type("neelam");
    fireEvent.change(screen.getByLabelText(/written in Tamil/), { target: { value: "x".repeat(33) } });
    await click("Save the word");
    expect(screen.getByRole("alert").textContent).toBe("Please keep it to 32 characters or fewer.");
    expect(await store.getSecret()).toEqual({ has: false, word: null });
  });
});
