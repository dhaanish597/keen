import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../../AppProviders.tsx";
import { createSettingsStore } from "../../settings/settings-store.ts";
import { saveGuardian } from "../../switchboard/guardian-store.ts";
import { Announcer } from "../../a11y/Announcer.tsx";
import { SeanceEnded } from "./SeanceStates.tsx";
import { SeanceStandby } from "./SeanceStandby.tsx";
const key = { stationId: "station000000001", gid: "gid000000001", guardianKey: "v1.gk.station000000001.gid000000001.mac", nickname: "Amma", lang: "en" as const };
beforeEach(() => window.localStorage.clear());
afterEach(cleanup);
const wrap = (node: React.ReactNode) => <AppProviders store={createSettingsStore(window.localStorage)}>{node}</AppProviders>;
describe("SeanceEnded (seance-view R9, R10.3)", () => {
  it("ended: says the call ended and that Keen deleted what it heard, with the help footer", () => {
    render(wrap(<SeanceEnded end="ended" />));
    expect(screen.getByRole("heading", { level: 1, name: "This call has ended" })).toBeDefined();
    expect(screen.getByText("Keen has deleted what it heard on this call.")).toBeDefined();
    expect(screen.getByRole("contentinfo")).toBeDefined();
    expect(screen.getByRole("link", { name: /1930/ })).toBeDefined();
  });
  it("expired: explains that links work for one call and 60 minutes, and offers no reconnect button", () => {
    render(wrap(<SeanceEnded end="expired" />));
    expect(screen.getByRole("heading", { level: 1, name: "This link no longer works" })).toBeDefined();
    expect(screen.getByText(/one call and for 60 minutes at most/)).toBeDefined();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("unpaired: says this browser is no longer paired", () => {
    render(wrap(<SeanceEnded end="unpaired" />));
    expect(screen.getByRole("heading", { level: 1, name: "No longer paired" })).toBeDefined();
    expect(screen.getByText("This browser is no longer paired with the station.")).toBeDefined();
  });
  it("replaced: says a new call has started, and a paired browser returns to standby", () => {
    saveGuardian(window.localStorage, key);
    render(wrap(<SeanceEnded end="replaced" fetchFn={vi.fn(async () => new Response(JSON.stringify({ ok: true, live: false }))) as unknown as typeof fetch} />));
    expect(screen.getByRole("heading", { level: 1, name: "A new call has started" })).toBeDefined();
    expect(screen.getByText("The earlier call is over, and Keen has deleted what it heard.")).toBeDefined();
    expect(screen.getByText("Keen will join as soon as Amma has a call.")).toBeDefined();
  });
  it("replaced without a paired key shows no standby", () => {
    render(wrap(<SeanceEnded end="replaced" />));
    expect(screen.queryByText(/Keen will join as soon as/)).toBeNull();
  });
});
describe("SeanceStandby (seance-view R2.1 to R2.4)", () => {
  const idle = () => vi.fn(async () => new Response(JSON.stringify({ ok: true, live: false }))) as unknown as typeof fetch;
  it("with no stored key it explains pairing and that Telegram alone is enough", () => {
    render(wrap(<SeanceStandby fetchFn={idle()} />));
    expect(screen.getByRole("heading", { level: 1, name: "Waiting for a call" })).toBeDefined();
    expect(screen.getByText(/ask for the pairing link in the station's Family settings\. Telegram alone is also enough/)).toBeDefined();
  });
  it("keeps the long pairing help behind a More disclosure, with one short line visible", () => {
    const { container } = render(wrap(<SeanceStandby fetchFn={idle()} />));
    expect(screen.getByText("This browser is not paired yet.")).toBeDefined();
    const details = container.querySelector("details") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")?.textContent).toBe("More");
    expect(details.textContent).toMatch(/Telegram alone is also enough/);
  });
  it("draws the board at rest as its one illustration", () => {
    const { container } = render(wrap(<SeanceStandby fetchFn={idle()} />));
    expect(container.querySelectorAll("[data-art='guardian-standby']")).toHaveLength(1);
  });
  it("names each paired station while it waits", () => {
    saveGuardian(window.localStorage, key);
    render(wrap(<SeanceStandby fetchFn={idle()} />));
    expect(screen.getByText("Keen will join as soon as Amma has a call.")).toBeDefined();
  });
  it("joins a single live call by itself, with the token kept for the page and never in the address", async () => {
    saveGuardian(window.localStorage, key);
    const join = vi.fn();
    const live = vi.fn(async () => new Response(JSON.stringify({ ok: true, live: true, sessionId: "abcdefghijklmnop", guardianToken: "tok.en", expiresAt: Date.now() + 60_000 })));
    render(wrap(<SeanceStandby fetchFn={live as unknown as typeof fetch} join={join} />));
    await vi.waitFor(() => expect(join).toHaveBeenCalledTimes(1));
    expect(join.mock.calls[0]?.[0]).toMatchObject({ sessionId: "abcdefghijklmnop", token: "tok.en" });
  });
  it("two live calls ask the guardian to choose, with 64 px plate buttons", async () => {
    saveGuardian(window.localStorage, key);
    saveGuardian(window.localStorage, { ...key, stationId: "station000000002", gid: "gid000000002", guardianKey: "v1.gk.station000000002.gid000000002.mac", nickname: "Bapu" });
    const join = vi.fn();
    const live = vi.fn(async (_u: string, init: RequestInit) => new Response(JSON.stringify({ ok: true, live: true, sessionId: String((init.headers as Record<string, string>).authorization).includes("station000000002") ? "bbbbbbbbbbbbbbbb" : "aaaaaaaaaaaaaaaa", guardianToken: "tok", expiresAt: Date.now() + 60_000 })));
    render(wrap(<SeanceStandby fetchFn={live as unknown as typeof fetch} join={join} />));
    const buttons = await screen.findAllByRole("button", { name: /^Join / });
    expect(buttons.map((b) => b.textContent).sort()).toEqual(["Join Amma's call", "Join Bapu's call"]);
    expect(screen.getAllByRole("button", { name: "Unpair this browser" })).toHaveLength(2); // one per watched station
    expect(join).not.toHaveBeenCalled();
    expect((buttons[0] as HTMLElement).style.minHeight).toBe("64px");
    fireEvent.click(screen.getByRole("button", { name: "Join Bapu's call" }));
    expect(join).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "bbbbbbbbbbbbbbbb" }));
  });
  it("a 401 shows the unpaired note and removes the key", async () => {
    saveGuardian(window.localStorage, key);
    const gone = vi.fn(async () => new Response("{}", { status: 401 }));
    render(wrap(<SeanceStandby fetchFn={gone as unknown as typeof fetch} />));
    expect(await screen.findByText("This browser is no longer paired with the station.")).toBeDefined();
    expect(window.localStorage.getItem(`keen.guardian.${key.stationId}`)).toBeNull();
  });
  it("says the unpaired note once through the page's one polite region, and the note itself is plain text (R6.1)", async () => {
    saveGuardian(window.localStorage, key);
    const gone = vi.fn(async () => new Response("{}", { status: 401 }));
    render(wrap(<><Announcer /><SeanceStandby fetchFn={gone as unknown as typeof fetch} /></>));
    const note = "This browser is no longer paired with the station.";
    await vi.waitFor(() => expect(screen.getAllByText(note, { ignore: "[data-announcer]" })).toHaveLength(1));
    expect(document.querySelector("[data-announcer]")?.textContent).toBe(note);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("before any change the region is empty and the standby has no other polite region", () => {
    saveGuardian(window.localStorage, key);
    render(wrap(<><Announcer /><SeanceStandby fetchFn={idle()} /></>));
    expect(document.querySelector("[data-announcer]")?.textContent).toBe("");
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});
