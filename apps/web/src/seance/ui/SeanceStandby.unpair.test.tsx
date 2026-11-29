import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Announcer } from "../../a11y/Announcer.tsx";
import { AppProviders } from "../../AppProviders.tsx";
import { createSettingsStore } from "../../settings/settings-store.ts";
import { listGuardians, saveGuardian, type StoredGuardian } from "../../switchboard/guardian-store.ts";
import { StandbyBody } from "./SeanceStandby.tsx";
const key = (n: number): StoredGuardian => ({
  stationId: `station${String(n).padStart(9, "0")}`, gid: `gid${String(n).padStart(9, "0")}`,
  guardianKey: `v1.gk.station${String(n).padStart(9, "0")}.gid${String(n).padStart(9, "0")}.mac`, nickname: `Amma${n}`, lang: "en",
});
beforeEach(() => { window.localStorage.clear(); });
afterEach(cleanup);
const announced = (): string => document.querySelector("[data-announcer]")?.textContent ?? "";
const idle = (path: string): Response => (path.includes("live") ? new Response(JSON.stringify({ ok: true, live: false })) : new Response("{}", { status: 200 }));
function show(fetchFn: typeof fetch) {
  render(<AppProviders store={createSettingsStore(window.localStorage)}><Announcer /><StandbyBody fetchFn={fetchFn} storage={window.localStorage} join={vi.fn()} /></AppProviders>);
}
describe("standby: unpair this browser (redaction-privacy: delete controls)", () => {
  it("offers Unpair for each watched station, and after it the station is no longer watched", async () => {
    saveGuardian(window.localStorage, key(1));
    saveGuardian(window.localStorage, key(2));
    const fetchFn = vi.fn<typeof fetch>(async (input) => idle(String(input)));
    show(fetchFn);
    expect(screen.getAllByRole("button", { name: "Unpair this browser" })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "Unpair this browser" })[0] as HTMLElement);
    fireEvent.click(screen.getByRole("button", { name: "Yes, unpair" }));
    await waitFor(() => expect(screen.getByText("This browser is unpaired from Amma1.", { ignore: "[data-announcer]" })).toBeTruthy());
    await waitFor(() => expect(announced()).toBe("This browser is unpaired from Amma1."));
    expect(screen.queryByText("Keen will join as soon as Amma1 has a call.")).toBeNull();
    expect(listGuardians(window.localStorage).map((g) => g.nickname)).toEqual(["Amma2"]);
    const deletes = fetchFn.mock.calls.filter(([, init]) => init?.method === "DELETE");
    expect(deletes).toHaveLength(1);
    expect(deletes[0]?.[0]).toBe("/api/guardian/me");
  });
});
