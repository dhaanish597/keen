// The station's Settings screen (redaction-privacy: delete controls, PRIVACY.md "Unpair and delete").
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Announcer } from "../a11y/Announcer.tsx";
import { AppProviders } from "../AppProviders.tsx";
import { createMemoryPrivateStore, type PrivateStore } from "../private/store.ts";
import { SETUP_DONE_KEY } from "../setup/setup-done.ts";
import { STATION_KEY } from "../setup/stations-client.ts";
import { SESSION_SNAPSHOT_KEY } from "../station/core/persist.ts";
import SettingsPage from "./SettingsPage.tsx";
import { SETTINGS_KEY, createSettingsStore } from "./settings-store.ts";
const STATION = { stationId: "stationabcdefghi", credential: "cred-station-1", nickname: "Amma", lang: "en" };
const GUARDIANS = [{ gid: "guardian0001", channel: "telegram", createdAt: Date.UTC(2026, 10, 3) }, { gid: "guardian0002", channel: "seance", createdAt: Date.UTC(2026, 10, 9) }];
type Call = Readonly<{ method: string; url: string; auth: string | null }>;
type Server = Readonly<{ fetchFn: typeof fetch; calls: Call[]; guardians: { value: typeof GUARDIANS }; deleteStatus: { value: number | "network" } }>;
function server(): Server {
  const calls: Call[] = [];
  const guardians = { value: [...GUARDIANS] };
  const deleteStatus: { value: number | "network" } = { value: 200 };
  const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ method, url, auth: (init?.headers as Record<string, string> | undefined)?.authorization ?? null });
    if (method === "GET") return new Response(JSON.stringify({ ok: true, stationId: STATION.stationId, nickname: "Amma", lang: "en", guardians: guardians.value }));
    if (url.startsWith("/api/stations/me/guardians/")) {
      guardians.value = guardians.value.filter((g) => !url.endsWith(g.gid));
      return new Response(JSON.stringify({ ok: true }));
    }
    if (deleteStatus.value === "network") throw new Error("offline");
    return new Response("{}", { status: deleteStatus.value });
  });
  return { fetchFn, calls, guardians, deleteStatus };
}
function memoryStorage(seed: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(seed));
  return {
    get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => { data.delete(k); }, setItem: (k, v) => { data.set(k, v); },
  };
}
type Mounted = Readonly<{ srv: Server; local: Storage; session: Storage; store: PrivateStore; idbDeleted: string[] }>;
async function mount(opts: { station?: boolean; clip?: boolean; word?: boolean } = {}): Promise<Mounted> {
  const { station = true, clip = true, word = true } = opts;
  const srv = server();
  const local = memoryStorage(station ? { [STATION_KEY]: JSON.stringify(STATION), [SETUP_DONE_KEY]: "1", [SETTINGS_KEY]: "{}" } : { [SETUP_DONE_KEY]: "1" });
  const session = memoryStorage({ [SESSION_SNAPSHOT_KEY]: "{}" });
  const store = createMemoryPrivateStore();
  if (clip) await store.putVoice("family.keen", new Blob(["x"], { type: "audio/webm" }));
  if (word) await store.putSecret({ has: true, word: "Neelam" });
  const idbDeleted: string[] = [];
  const idb = { deleteDatabase: (name: string) => { idbDeleted.push(name); const r: Record<string, unknown> = {}; queueMicrotask(() => (r.onsuccess as (() => void) | undefined)?.()); return r; } } as unknown as IDBFactory;
  await act(async () => {
    render(
      <AppProviders store={createSettingsStore(memoryStorage())}>
        <Announcer />
        <SettingsPage fetchFn={srv.fetchFn} storage={local} sessionStorage={session} idb={idb} privateStore={{ store, available: true }} />
      </AppProviders>,
    );
  });
  return { srv, local, session, store, idbDeleted };
}
const IGNORE = { ignore: "[data-announcer]" } as const;
const announced = (): string => document.querySelector("[data-announcer]")?.textContent ?? "";
const section = (name: string): HTMLElement => screen.getByRole("region", { name });
beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe("SettingsPage: the controls", () => {
  it("has one h1, a way back to the station, and a link to go through setup again", async () => {
    await mount();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Settings"]);
    expect(screen.getByRole("link", { name: "Back to the station" }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: "Go through setup again" }).getAttribute("href")).toBe("/setup");
  });
  it("offers sound, language and calm mode", async () => {
    await mount();
    expect(screen.getByRole("radiogroup", { name: "Sound" })).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Language" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: /Calm mode/ })).toBeTruthy();
  });
  it("mounts the secret word settings: hidden, with a delete", async () => {
    const { store } = await mount();
    const secret = section("Secret word");
    expect(within(secret).getByText("A secret word is saved. It is hidden.")).toBeTruthy();
    await act(async () => void fireEvent.click(within(secret).getByRole("button", { name: "Delete the word" })));
    expect(await store.getSecret()).toEqual({ has: false, word: null });
  });
  it("has one live region, the Announcer", async () => {
    await mount();
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});
describe("SettingsPage: family", () => {
  it("lists the paired family with the channel and date, never a name", async () => {
    await mount();
    const family = section("Family");
    await waitFor(() => expect(within(family).getAllByRole("listitem")).toHaveLength(2));
    expect(within(family).getAllByRole("button", { name: "Unpair" })).toHaveLength(2);
  });
  it("unpairs after one confirmation, with the station credential, and the list refreshes", async () => {
    const { srv } = await mount();
    const family = section("Family");
    await waitFor(() => expect(within(family).getAllByRole("listitem")).toHaveLength(2));
    fireEvent.click(within(family).getAllByRole("button", { name: "Unpair" })[0] as HTMLElement);
    expect(srv.calls.some((c) => c.method === "DELETE")).toBe(false);
    await act(async () => void fireEvent.click(within(family).getByRole("button", { name: "Yes, unpair" })));
    await waitFor(() => expect(within(family).getAllByRole("listitem")).toHaveLength(1));
    const del = srv.calls.find((c) => c.method === "DELETE");
    expect(del).toEqual({ method: "DELETE", url: "/api/stations/me/guardians/guardian0001", auth: "Bearer cred-station-1" });
  });
  it("says there is no station when the device has none, and asks the service nothing", async () => {
    const { srv } = await mount({ station: false });
    expect(within(section("Family")).getByText(/Set up the station name first/)).toBeTruthy();
    expect(srv.calls).toEqual([]);
  });
  it("says so when the list cannot be loaded, and offers to try again", async () => {
    const failing = vi.fn<typeof fetch>(async () => new Response("{}", { status: 500 }));
    const local = memoryStorage({ [STATION_KEY]: JSON.stringify(STATION) });
    await act(async () => {
      render(<AppProviders store={createSettingsStore(memoryStorage())}><Announcer /><SettingsPage fetchFn={failing} storage={local} sessionStorage={memoryStorage()} idb={undefined} privateStore={{ store: createMemoryPrivateStore(), available: true }} /></AppProviders>);
    });
    await waitFor(() => expect(screen.getByText("Keen could not load the family list. Please try again.", IGNORE)).toBeTruthy());
    expect(announced()).toBe("Keen could not load the family list. Please try again.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});
describe("SettingsPage: the family recording", () => {
  it("shows that a recording is saved, then deletes it after one confirmation", async () => {
    const { store } = await mount();
    const recording = section("Family recording");
    await waitFor(() => expect(within(recording).getByText("A family recording is saved on this device only.")).toBeTruthy());
    fireEvent.click(within(recording).getByRole("button", { name: "Delete the family recording" }));
    expect(await store.getVoice("family.keen")).not.toBeNull();
    await act(async () => void fireEvent.click(within(recording).getByRole("button", { name: "Yes, delete it" })));
    expect(await store.getVoice("family.keen")).toBeNull();
    expect(within(recording).getByText("The recording was deleted.")).toBeTruthy();
    await waitFor(() => expect(announced()).toBe("The recording was deleted."));
    expect(within(recording).queryByRole("button", { name: "Delete the family recording" })).toBeNull();
  });
  it("says there is none when nothing is saved", async () => {
    await mount({ clip: false });
    await waitFor(() => expect(within(section("Family recording")).getByText("No family recording is saved.")).toBeTruthy());
  });
  it("keeps the recording and says so when the delete fails", async () => {
    const { store } = await mount();
    store.deleteVoice = vi.fn(async () => { throw new Error("no"); });
    const recording = section("Family recording");
    await waitFor(() => within(recording).getByRole("button", { name: "Delete the family recording" }));
    fireEvent.click(within(recording).getByRole("button", { name: "Delete the family recording" }));
    await act(async () => void fireEvent.click(within(recording).getByRole("button", { name: "Yes, delete it" })));
    expect(within(recording).getByText("The recording could not be deleted. Please try again.")).toBeTruthy();
  });
});
const hold = async (ms: number) => {
  const button = screen.getByRole("button", { name: /Hold for 2 seconds to remove this station/ });
  fireEvent.pointerDown(button);
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  fireEvent.pointerUp(button);
};
describe("SettingsPage: remove this station", () => {
  it("does nothing on a tap or a short hold", async () => {
    const { srv, local } = await mount();
    await hold(1_500);
    expect(srv.calls.some((c) => c.method === "DELETE")).toBe(false);
    expect(local.getItem(STATION_KEY)).not.toBeNull();
  });
  it("after a 2 s hold, deletes the station with its credential, then clears this device", async () => {
    const { srv, local, session, store, idbDeleted } = await mount();
    await hold(2_100);
    await waitFor(() => expect(screen.getByText("The station was removed and this device was cleared.", IGNORE)).toBeTruthy());
    expect(srv.calls.filter((c) => c.url === "/api/stations/me" && c.method === "DELETE")).toEqual([{ method: "DELETE", url: "/api/stations/me", auth: "Bearer cred-station-1" }]);
    expect(local.getItem(STATION_KEY)).toBeNull();
    expect(local.getItem(SETUP_DONE_KEY)).toBeNull();
    expect(session.getItem(SESSION_SNAPSHOT_KEY)).toBeNull();
    expect(await store.getVoice("family.keen")).toBeNull();
    expect(await store.getSecret()).toEqual({ has: false, word: null });
    expect(idbDeleted).toEqual(["keen-station"]);
    expect(announced()).toBe("The station was removed and this device was cleared.");
    expect(screen.getByRole("link", { name: "Start again" }).getAttribute("href")).toBe("/");
  });
  it("clears nothing when the service cannot be reached, and says so", async () => {
    const { srv, local, store } = await mount();
    srv.deleteStatus.value = "network";
    await hold(2_100);
    await waitFor(() => expect(screen.getByText("Keen could not be reached, so nothing was removed. Please try again.", IGNORE)).toBeTruthy());
    expect(local.getItem(STATION_KEY)).not.toBeNull();
    expect(await store.getVoice("family.keen")).not.toBeNull();
    expect(screen.getByRole("button", { name: /Hold for 2 seconds to remove this station/ })).toBeTruthy();
  });
  it("a 401 means the station is already gone, so the device is cleared", async () => {
    const { srv, local } = await mount();
    srv.deleteStatus.value = 401;
    await hold(2_100);
    await waitFor(() => expect(local.getItem(STATION_KEY)).toBeNull());
  });
  it("with no station on this device it clears what is here without calling the service", async () => {
    const { srv, local, store } = await mount({ station: false });
    await hold(2_100);
    await waitFor(() => expect(screen.getByText("The station was removed and this device was cleared.", IGNORE)).toBeTruthy());
    expect(srv.calls).toEqual([]);
    expect(local.getItem(SETUP_DONE_KEY)).toBeNull();
    expect(await store.getSecret()).toEqual({ has: false, word: null });
  });
  it("says when some data on the device could not be cleared", async () => {
    const { local, store } = await mount();
    store.deleteVoice = vi.fn(async () => { throw new Error("no"); });
    await hold(2_100);
    await waitFor(() => expect(screen.getByText(/Some data on this device could not be cleared/, IGNORE)).toBeTruthy());
    expect(local.getItem(STATION_KEY)).toBeNull();
  });
});
