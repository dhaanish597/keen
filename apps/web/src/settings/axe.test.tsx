// /settings as plates: structure, pictograms per section, the danger plate, and axe-core (no layout in jsdom,
// so colour contrast is covered by the token ratios P50 and the Playwright sweep).
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Announcer } from "../a11y/Announcer.tsx";
import { AppProviders } from "../AppProviders.tsx";
import { createMemoryPrivateStore } from "../private/store.ts";
import { STATION_KEY } from "../setup/stations-client.ts";
import SettingsPage from "./SettingsPage.tsx";
import { createSettingsStore } from "./settings-store.ts";

type Axe = { run: (node: Element, options: object) => Promise<{ violations: { id: string; nodes: unknown[] }[] }> };
const requireFrom = createRequire(createRequire(import.meta.url).resolve("@axe-core/playwright"));
const axe = requireFrom("axe-core") as Axe;
afterEach(cleanup);

function storage(seed: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(seed));
  return {
    get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => { data.delete(k); }, setItem: (k, v) => { data.set(k, v); },
  };
}
const STATION = { stationId: "stationabcdefghi", credential: "cred-station-1", nickname: "Amma", lang: "en" };
const GUARDIANS = [{ gid: "guardian0001", channel: "telegram", createdAt: Date.UTC(2026, 10, 3) }, { gid: "guardian0002", channel: "seance", createdAt: Date.UTC(2026, 10, 9) }];
const fetchFn = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ ok: true, stationId: STATION.stationId, nickname: "Amma", lang: "en", guardians: GUARDIANS })));

async function mount(paired: boolean, clip: boolean) {
  const store = createMemoryPrivateStore();
  if (clip) await store.putVoice("family.keen", new Blob(["x"], { type: "audio/webm" }));
  const local = storage(paired ? { [STATION_KEY]: JSON.stringify(STATION) } : {});
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(
      <AppProviders store={createSettingsStore(storage())}>
        <Announcer />
        <SettingsPage fetchFn={fetchFn} storage={local} sessionStorage={storage()} idb={undefined} privateStore={{ store, available: true }} />
      </AppProviders>,
    );
  });
  return view;
}

describe("/settings as plates (lane Y)", () => {
  it("gives every section a pictogram and a heading, as a named region", async () => {
    await mount(true, true);
    for (const name of ["Sound", "Language", "Display", "Family", "Family recording", "Remove this station"]) {
      const region = screen.getByRole("region", { name });
      expect(region.querySelector("svg")).not.toBeNull();
      expect(within(region).getByRole("heading", { level: 2, name })).toBeDefined();
    }
  });
  it("shows Sound as three plates in a real radio group", async () => {
    await mount(true, true);
    const group = screen.getByRole("radiogroup", { name: "Sound" });
    expect(within(group).getAllByRole("radio").map((r) => r.getAttribute("value"))).toEqual(["calm", "full", "off"]);
  });
  it("draws the removal as a danger plate with a long explanation behind More", async () => {
    await mount(true, true);
    const remove = screen.getByRole("region", { name: "Remove this station" });
    expect(within(remove).getByRole("button", { name: /Hold for 2 seconds/ }).className).toContain("plate-danger");
    expect(within(remove).getByText(/Keen's service/).closest("details")?.querySelector("summary")?.textContent).toBe("More");
  });
  it("uses a different pictogram for a saved recording and for none", async () => {
    await mount(true, true);
    const have = await screen.findByText("A family recording is saved on this device only.");
    const withClip = have.closest("section")?.querySelector("svg")?.innerHTML;
    cleanup();
    await mount(true, false);
    const none = await screen.findByText("No family recording is saved.");
    expect(none.closest("section")?.querySelector("svg")?.innerHTML).not.toBe(withClip);
  });
  it.each([[true, true], [true, false], [false, false]] as const)("finds no axe violation (paired %s, recording %s)", async (paired, clip) => {
    const { container } = await mount(paired, clip);
    await screen.findByRole("region", { name: "Family" });
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(result.violations.map((v) => `${v.id} x${v.nodes.length}`)).toEqual([]);
  });
});
