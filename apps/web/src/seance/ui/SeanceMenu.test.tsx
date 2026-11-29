import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppProviders } from "../../AppProviders.tsx";
import { createSettingsStore, type SettingsStore } from "../../settings/settings-store.ts";
import { SeanceMenu } from "./SeanceMenu.tsx";
let store: SettingsStore;
beforeEach(() => { window.localStorage.clear(); store = createSettingsStore(window.localStorage); });
afterEach(cleanup);
const show = (showPairOffer: boolean) => render(<AppProviders store={store}><SeanceMenu showPairOffer={showPairOffer} /></AppProviders>);
const toggle = () => screen.getByRole("button", { name: "Menu" });
describe("SeanceMenu (seance-view R2.3, R10.1)", () => {
  it("is a 56 px disclosure button that opens and closes the panel", () => {
    show(false);
    expect(toggle().style.minHeight).toBe("56px");
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("radiogroup", { name: "Language" })).toBeNull();
    fireEvent.click(toggle());
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("radiogroup", { name: "Language" })).toBeDefined();
    fireEvent.click(toggle());
    expect(screen.queryByRole("radiogroup", { name: "Language" })).toBeNull();
  });
  it("changes the language and stores it", () => {
    show(false);
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole("radio", { name: "हिन्दी" }));
    expect(store.get().lang).toBe("hi");
  });
  it("turns calm mode on and off with a switch whose state is also text", () => {
    show(false);
    fireEvent.click(toggle());
    const calm = screen.getByRole("switch", { name: /Calm mode/ });
    expect(calm.getAttribute("aria-checked")).toBe("false");
    const label = calm.closest("label") as HTMLElement;
    expect(within(label).getByText("Off")).toBeDefined();
    fireEvent.click(calm);
    expect(store.get().calm).toBe(true);
    expect(calm.getAttribute("aria-checked")).toBe("true");
    expect(within(label).getByText("On")).toBeDefined();
  });
  it("holds the guardian sound setting", () => {
    show(false);
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole("radio", { name: "Off" }));
    expect(store.get().sound).toBe("off");
  });
  it("offers pairing only when asked, inside the menu and never as a main action", () => {
    show(false);
    fireEvent.click(toggle());
    expect(screen.queryByText(/Join future calls from this browser/)).toBeNull();
    cleanup();
    show(true);
    expect(screen.queryByText(/Join future calls from this browser/)).toBeNull();
    fireEvent.click(toggle());
    expect(screen.getByText(/Join future calls from this browser/)).toBeDefined();
  });
});
describe("SeanceMenu: unpair this browser (redaction-privacy: delete controls)", () => {
  const guardian = { stationId: "abcdefghijklmnop", gid: "guardian0001", guardianKey: `v1.gk.abcdefghijklmnop.guardian0001.${"m".repeat(43)}`, nickname: "Amma", lang: "en" as const };
  const showWith = (g: typeof guardian | null) => render(<AppProviders store={store}><SeanceMenu showPairOffer={false} guardian={g} /></AppProviders>);
  it("offers it inside the opened menu when this browser holds a key", () => {
    showWith(guardian);
    expect(screen.queryByRole("button", { name: "Unpair this browser" })).toBeNull();
    fireEvent.click(toggle());
    expect(screen.getByRole("button", { name: "Unpair this browser" })).toBeDefined();
  });
  it("does not offer it without a key", () => {
    showWith(null);
    fireEvent.click(toggle());
    expect(screen.queryByRole("button", { name: "Unpair this browser" })).toBeNull();
  });
});
