import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Announcer } from "../../a11y/Announcer.tsx";
import { AppProviders } from "../../AppProviders.tsx";
import { createSettingsStore } from "../../settings/settings-store.ts";
import { loadGuardian, saveGuardian, type StoredGuardian } from "../../switchboard/guardian-store.ts";
import { UnpairBrowser } from "./UnpairBrowser.tsx";
const STATION = "abcdefghijklmnop";
const guardian: StoredGuardian = { stationId: STATION, gid: "guardian0001", guardianKey: `v1.gk.${STATION}.guardian0001.${"m".repeat(43)}`, nickname: "Amma", lang: "en" };
beforeEach(() => { window.localStorage.clear(); saveGuardian(window.localStorage, guardian); });
afterEach(cleanup);
const announced = (): string => document.querySelector("[data-announcer]")?.textContent ?? "";
function show(fetchFn: typeof fetch, onDone = vi.fn()) {
  render(<AppProviders store={createSettingsStore(window.localStorage)}><Announcer /><UnpairBrowser guardian={guardian} fetchFn={fetchFn} storage={window.localStorage} onDone={onDone} /></AppProviders>);
  return onDone;
}
const ask = () => fireEvent.click(screen.getByRole("button", { name: "Unpair this browser" }));
describe("UnpairBrowser (redaction-privacy: delete controls, séance side)", () => {
  it("asks once, naming the station, before it sends anything", () => {
    const fetchFn = vi.fn<typeof fetch>();
    show(fetchFn);
    ask();
    expect(screen.getByText("This browser will stop getting calls from Amma.", { ignore: "[data-announcer]" })).toBeTruthy();
    expect(fetchFn).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(screen.getByRole("button", { name: "Unpair this browser" })).toBeTruthy();
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it("deletes the guardian on the server with the stored key, then forgets the key on this browser", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response("{}", { status: 200 }));
    const onDone = show(fetchFn);
    ask();
    fireEvent.click(screen.getByRole("button", { name: "Yes, unpair" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(guardian));
    expect((fetchFn.mock.calls[0]?.[1] as RequestInit).headers).toEqual({ authorization: `Bearer ${guardian.guardianKey}` });
    expect(loadGuardian(window.localStorage, STATION)).toBeNull();
  });
  it("a 401 means it was already unpaired: the key still goes", async () => {
    const onDone = show(vi.fn<typeof fetch>(async () => new Response("{}", { status: 401 })));
    ask();
    fireEvent.click(screen.getByRole("button", { name: "Yes, unpair" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(loadGuardian(window.localStorage, STATION)).toBeNull();
  });
  it("on a network failure it says nothing changed, keeps the key and offers to try again", async () => {
    const onDone = show(vi.fn<typeof fetch>().mockRejectedValue(new Error("offline")));
    ask();
    fireEvent.click(screen.getByRole("button", { name: "Yes, unpair" }));
    await waitFor(() => expect(screen.getByText("Keen could not be reached. Nothing changed. Please try again.", { ignore: "[data-announcer]" })).toBeTruthy());
    await waitFor(() => expect(announced()).toBe("Keen could not be reached. Nothing changed. Please try again."));
    expect(onDone).not.toHaveBeenCalled();
    expect(loadGuardian(window.localStorage, STATION)).not.toBeNull();
    expect(screen.getByRole("button", { name: "Unpair this browser" })).toBeTruthy();
  });
  it("has a 56 px target and one live region (the Announcer)", () => {
    show(vi.fn<typeof fetch>());
    expect(screen.getByRole("button", { name: "Unpair this browser" }).style.minHeight).toBe("56px");
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});
