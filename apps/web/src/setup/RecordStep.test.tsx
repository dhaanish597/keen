import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppProviders } from "../AppProviders.tsx";
import { PrivateStoreError, createMemoryPrivateStore, createUnavailablePrivateStore, type PrivateStore } from "../private/store.ts";
import { fakeRecorderEnv } from "../private/test/fake-recorder.ts";
import { RecordStep, type RecordStepProps } from "./RecordStep.tsx";

const SCRIPT = "It's me. Please hang up now and call me back.";

function setup(over: Partial<RecordStepProps> = {}, store: PrivateStore = createMemoryPrivateStore()) {
  const env = fakeRecorderEnv();
  const props: RecordStepProps = {
    store: { store, available: true },
    recorderDeps: env.deps,
    play: vi.fn(async () => undefined),
    persist: vi.fn(async () => true),
    onNext: vi.fn(),
    onSkip: vi.fn(),
    ...over,
  };
  render(
    <AppProviders>
      <RecordStep {...props} />
    </AppProviders>,
  );
  return { env, props, store };
}
const click = async (name: string | RegExp) => {
  await act(async () => void fireEvent.click(screen.getByRole("button", { name })));
};
beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("RecordStep (the-keen R5)", () => {
  it("suggests words that are always true and says the clip stays on this device", () => {
    setup();
    expect(screen.getByText(SCRIPT)).toBeDefined();
    expect(SCRIPT).not.toMatch(/know|aware|heard/i);
    expect(screen.getByText(/never uploaded/)).toBeDefined();
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeDefined();
  });
  it("records, stores the clip in the private store, asks the browser to keep it and shows the result", async () => {
    const { store, props } = setup();
    await click("Record");
    expect(screen.getByText("Recording…")).toBeDefined();
    await click("Stop");
    expect(await (await store.getVoice("family.keen"))?.text()).toBe("family voice");
    expect(props.persist).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Saved on this device. The browser will keep it.")).toBeDefined();
  });
  it("tells the family when the browser may clear the clip", async () => {
    setup({ persist: vi.fn(async () => false) });
    await click("Record");
    await click("Stop");
    expect(screen.getByText(/the browser may remove it/)).toBeDefined();
  });
  it("offers play, record again, delete and next once there is a clip", async () => {
    const { props, store } = setup();
    await click("Record");
    await click("Stop");
    await click("Play");
    expect(props.play).toHaveBeenCalledTimes(1);
    expect(await (vi.mocked(props.play).mock.calls[0]?.[0] as Blob).text()).toBe("family voice");
    await click("Next");
    expect(props.onNext).toHaveBeenCalledTimes(1);
    await click("Delete");
    expect(await store.getVoice("family.keen")).toBeNull();
    expect(screen.getByRole("button", { name: "Record" })).toBeDefined();
  });
  it("record again replaces the clip", async () => {
    const { store, env } = setup();
    await click("Record");
    await click("Stop");
    env.recorder.chunks = [new Blob(["second take"], { type: "audio/webm" })];
    await click("Record again");
    await click("Stop");
    expect(await (await store.getVoice("family.keen"))?.text()).toBe("second take");
  });
  it("stops by itself at 15 s and keeps the clip", async () => {
    const { store } = setup();
    await click("Record");
    await act(async () => void (await vi.advanceTimersByTimeAsync(15_000)));
    expect(await store.getVoice("family.keen")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Play" })).toBeDefined();
  });
  it("shows an existing clip with Play and Delete", async () => {
    const store = createMemoryPrivateStore();
    await store.putVoice("family.keen", new Blob(["old"], { type: "audio/webm" }));
    setup({}, store);
    expect(await screen.findByRole("button", { name: "Play" })).toBeDefined();
  });
  it("says calmly that the microphone is not allowed, and continues without the clip", async () => {
    const denied = fakeRecorderEnv({ getUserMedia: vi.fn(async () => Promise.reject(new DOMException("no", "NotAllowedError"))) });
    const { store } = setup({ recorderDeps: denied.deps });
    await click("Record");
    expect(screen.getByRole("alert").textContent).toMatch(/microphone is not allowed/);
    expect(await store.getVoice("family.keen")).toBeNull();
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeDefined();
  });
  it("says so when the browser cannot record, and offers no Record button", () => {
    setup({ recorderDeps: null });
    expect(screen.getByRole("alert").textContent).toMatch(/cannot record/);
    expect(screen.queryByRole("button", { name: "Record" })).toBeNull();
  });
  it("says so when recordings cannot be kept, and offers no Record button", () => {
    setup({ store: { store: createUnavailablePrivateStore(), available: false } });
    expect(screen.getByRole("alert").textContent).toMatch(/cannot keep it on this device/);
    expect(screen.queryByRole("button", { name: "Record" })).toBeNull();
  });
  it("says there is no room when the store is full, and keeps no clip", async () => {
    const full: PrivateStore = {
      ...createMemoryPrivateStore(),
      putVoice: async () => {
        throw new PrivateStoreError("quota", "full");
      },
    };
    setup({}, full);
    await click("Record");
    await click("Stop");
    expect(screen.getByRole("alert").textContent).toMatch(/no room left/);
    expect(screen.getByRole("button", { name: "Record" })).toBeDefined();
  });
  it("stops the microphone if the step is left while recording", async () => {
    const { env } = setup();
    await click("Record");
    cleanup();
    expect(env.track.stop).toHaveBeenCalled();
  });
  it("Skip for now runs onSkip", async () => {
    const { props } = setup();
    await click("Skip for now");
    expect(props.onSkip).toHaveBeenCalledTimes(1);
  });
});
