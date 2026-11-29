import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AppProviders } from "../AppProviders.tsx";
import { Announcer } from "../a11y/Announcer.tsx";
import { createSettingsStore, type SettingsStore } from "../settings/settings-store.ts";
import { createMemoryPrivateStore } from "../private/store.ts";
import { SetupFlow, type SetupFlowProps } from "./SetupFlow.tsx";
import { STATION_KEY } from "./stations-client.ts";

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  };
}
const GOOD = { ok: true, stationId: "abcdefghijklmnop", stationCredential: "cred-123", nickname: "Amma", lang: "en" };
type Fetch = ReturnType<typeof vi.fn<typeof fetch>>;

function setup(props: Partial<SetupFlowProps> & { fetchFn?: Fetch } = {}) {
  const store: SettingsStore = createSettingsStore(memoryStorage());
  const storage = memoryStorage();
  const onFinish = vi.fn();
  const fetchFn: Fetch = props.fetchFn ?? vi.fn<typeof fetch>(async () => new Response(JSON.stringify(GOOD)));
  render(
    <AppProviders store={store}>
      <Announcer />
      <SetupFlow
        privateStore={{ store: createMemoryPrivateStore(), available: true }}
        recorderDeps={null}
        {...props}
        fetchFn={fetchFn}
        storage={storage}
        onFinish={onFinish}
      />
    </AppProviders>,
  );
  return { store, storage, onFinish, fetchFn };
}
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (value: string) => fireEvent.change(screen.getByRole("textbox"), { target: { value } });
const skip = () => click("Skip for now");
afterEach(cleanup);

describe("language step", () => {
  it("offers English, Hindi and Tamil by their own names, and one step per screen", () => {
    setup();
    expect(heading()).toBe("Choose your language");
    for (const name of ["English", "हिन्दी", "தமிழ்"]) expect(screen.getByRole("button", { name })).toBeDefined();
    expect(screen.getByText(/Step 1 of \d/)).toBeDefined();
  });
  it("saves the choice, switches the screen to that language and moves on", () => {
    const { store } = setup();
    click("हिन्दी");
    expect(store.get().lang).toBe("hi");
    expect(heading()).toBe("यह स्टेशन किसके लिए है?");
  });
  it("moves focus to the new heading", () => {
    setup();
    click("English");
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });
});

describe("who is it for", () => {
  it("a parent turns calm mode and Sound Calm on", () => {
    const { store } = setup({ initialStep: "for_whom" });
    click("A parent");
    expect(store.get()).toMatchObject({ forParent: true, calm: true, sound: "calm" });
    expect(heading()).toBe("Name this station");
  });
  it("me turns calm mode off and Sound to Full", () => {
    const { store } = setup({ initialStep: "for_whom" });
    store.update({ calm: true, sound: "calm", forParent: true });
    click("Me");
    expect(store.get()).toMatchObject({ forParent: false, calm: false, sound: "full" });
  });
});

describe("nickname step", () => {
  it("states the 24 character limit and limits the field to it", () => {
    setup({ initialStep: "nickname" });
    expect(screen.getByLabelText(/up to 24 characters/)).toBeDefined();
    expect(screen.getByRole("textbox").getAttribute("maxlength")).toBe("24");
  });
  it("asks for a name when the field is empty, without calling the service", () => {
    const { fetchFn } = setup({ initialStep: "nickname" });
    click("Next");
    expect(screen.getByRole("alert").textContent).toBe("Please type a name.");
    expect(screen.getByRole("textbox").getAttribute("aria-invalid")).toBe("true");
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it("rejects more than 24 characters and names with numbers", () => {
    const { fetchFn } = setup({ initialStep: "nickname" });
    type("A".repeat(25));
    click("Next");
    expect(screen.getByRole("alert").textContent).toBe("Please keep it to 24 characters or fewer.");
    type("Amma 9876543210");
    click("Next");
    expect(screen.getByRole("alert").textContent).toBe("Please use a short name without numbers or links.");
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it("registers the station, stores the credential under keen.station and moves on", async () => {
    const { fetchFn, storage } = setup({ initialStep: "nickname" });
    type("  Amma ");
    click("Next");
    await waitFor(() => expect(heading()).not.toBe("Name this station"));
    const [url, init] = vi.mocked(fetchFn).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/stations");
    expect(JSON.parse(String(init.body))).toEqual({ nickname: "Amma", lang: "en" });
    expect(JSON.parse(storage.getItem(STATION_KEY) ?? "{}")).toMatchObject({ stationId: "abcdefghijklmnop", credential: "cred-123" });
  });
  it("on failure says so calmly, keeps the answer and offers Try again and Continue without family", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => Promise.reject(new Error("offline")));
    const { storage } = setup({ initialStep: "nickname", fetchFn });
    type("Amma");
    click("Next");
    await screen.findByText(/could not reach the family service/);
    expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("Amma");
    expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Continue without family" })).toBeDefined();
    expect(storage.getItem(STATION_KEY)).toBeNull();
  });
  it("Try again calls the service again with the same answer, and can succeed", async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(new Response(JSON.stringify(GOOD)));
    const { storage } = setup({ initialStep: "nickname", fetchFn });
    type("Amma");
    click("Next");
    await screen.findByRole("button", { name: "Try again" });
    click("Try again");
    await waitFor(() => expect(storage.getItem(STATION_KEY)).not.toBeNull());
    expect(vi.mocked(fetchFn).mock.calls.filter(([url]) => url === "/api/stations")).toHaveLength(2);
  });
  it("Continue without family moves on with no station", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response("{}", { status: 500 }));
    const { storage } = setup({ initialStep: "nickname", fetchFn });
    type("Amma");
    click("Next");
    await screen.findByRole("button", { name: "Continue without family" });
    click("Continue without family");
    expect(heading()).not.toBe("Name this station");
    expect(storage.getItem(STATION_KEY)).toBeNull();
  });
  it("shows the working state while it waits, and does not send twice on a double tap", async () => {
    let finish: (r: Response) => void = () => undefined;
    const fetchFn = vi.fn<typeof fetch>(() => new Promise<Response>((resolve) => void (finish = resolve)));
    setup({ initialStep: "nickname", fetchFn });
    type("Amma");
    click("Next");
    expect(screen.getByText("Setting up…", { ignore: "[data-announcer]" })).toBeTruthy();
    expect(document.querySelector("[data-announcer]")?.textContent).toBe("Setting up…");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    fireEvent.submit(screen.getByRole("textbox").closest("form") as HTMLFormElement);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    finish(new Response(JSON.stringify(GOOD)));
    await waitFor(() => expect(heading()).not.toBe("Name this station"));
  });
});

describe("every step can be skipped and reached again", () => {
  it("skips each step without saving anything", () => {
    const { store, fetchFn } = setup();
    skip();
    expect(heading()).toBe("Who is this station for?");
    skip();
    expect(heading()).toBe("Name this station");
    skip();
    expect(heading()).not.toBe("Name this station");
    expect(store.get()).toMatchObject({ lang: "en", calm: false, forParent: false });
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it("can start at any step, for the Settings entry", () => {
    setup({ initialStep: "for_whom" });
    expect(heading()).toBe("Who is this station for?");
  });
});

describe("the-keen's optional steps", () => {
  it("offers pairing, then the family voice line, then the secret word, each skippable, then finishes", () => {
    setup({ initialStep: "pair" });
    skip();
    expect(heading()).toBe("Record a message from your family");
    skip();
    expect(heading()).toBe("A secret word");
    skip();
    expect(heading()).toBe("Keen is ready");
  });
  it("offers pairing right after the nickname, and can open it directly, for Settings", () => {
    setup({ initialStep: "nickname" });
    skip();
    expect(heading()).toBe("Pair with family");
  });
  it("can open the record or secret step directly, for Settings", () => {
    setup({ initialStep: "secret" });
    expect(heading()).toBe("A secret word");
  });
  it("counts every asking step", () => {
    setup({ initialStep: "secret" });
    expect(screen.getByText("Step 6 of 6")).toBeDefined();
  });
});

describe("done", () => {
  it("ends with one action that finishes setup", () => {
    const { onFinish } = setup({ initialStep: "done" });
    expect(heading()).toBe("Keen is ready");
    click("Go to Keen");
    expect(onFinish).toHaveBeenCalledTimes(1);
  });
});
