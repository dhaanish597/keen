import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Announcer } from "../../a11y/Announcer.tsx";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import { guardianKeyName, loadGuardian } from "../guardian-store.ts";
import { PairPage } from "./PairPage.tsx";
const CODE = `S${"a".repeat(16)}${"b".repeat(10)}0000zzz${"c".repeat(22)}`;
const STATION = "abcdefghijklmnop";
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => { data.delete(k); }, setItem: (k, v) => { data.set(k, v); },
  };
}
type Fetch = ReturnType<typeof vi.fn<typeof fetch>>;
const GOOD = { ok: true, gid: "guardian0001", guardianKey: `v1.gk.${STATION}.guardian0001.${"m".repeat(43)}`, nickname: "Amma", stationId: STATION };
function setup(hash: string, fetchFn: Fetch = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(GOOD))), lang: "en" | "hi" = "en") {
  const storage = memoryStorage();
  const openExternal = vi.fn();
  const clearFragment = vi.fn();
  render(
    <I18nProvider lang={lang}>
      <Announcer />
      <PairPage hash={hash} fetchFn={fetchFn} storage={storage} openExternal={openExternal} clearFragment={clearFragment} />
    </I18nProvider>,
  );
  return { storage, openExternal, clearFragment, fetchFn };
}
afterEach(cleanup);
const IGNORE = { ignore: "[data-announcer]" } as const;
const message = (text: string | RegExp): HTMLElement => screen.getByText(text, IGNORE);
const announced = (): string => document.querySelector("[data-announcer]")?.textContent ?? "";
describe("PairPage (R5.1, R5.2)", () => {
  it("reads the code from the fragment and offers two actions, sending nothing yet", () => {
    const { fetchFn, openExternal } = setup(`#c=${CODE}`);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Pair with a Keen station");
    expect(screen.getByRole("button", { name: "Get taar on Telegram" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Use this browser" })).toBeTruthy();
    expect(fetchFn).not.toHaveBeenCalled();
    expect(openExternal).not.toHaveBeenCalled();
  });
  it("shows three numbered pictogram steps as a list, in the order of the flow, and one illustration", () => {
    const { container } = render(<I18nProvider lang="en"><PairPage hash={`#c=${CODE}`} /></I18nProvider>);
    const steps = [...container.querySelectorAll("ol > li")];
    expect(steps.map((li) => li.textContent)).toEqual(["1Open the link or scan the code", "2Choose Telegram or this browser", "3You get a taar when a call sounds unsafe"]);
    for (const li of steps) expect(li.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    expect(container.querySelectorAll("[data-art='guardian-pair']")).toHaveLength(1);
  });
  it("Telegram is the main plate button with the Telegram pictogram; this browser is a white plate", () => {
    setup(`#c=${CODE}`);
    const telegram = screen.getByRole("button", { name: "Get taar on Telegram" });
    expect(telegram.className).toContain("btn-plate");
    expect(telegram.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Use this browser" }).className).not.toContain("btn-plate");
  });
  it("opens Telegram with the same code, and still sends nothing to Keen", () => {
    const { fetchFn, openExternal, clearFragment } = setup(`#c=${CODE}&x=1`);
    fireEvent.click(screen.getByRole("button", { name: "Get taar on Telegram" }));
    expect(openExternal).toHaveBeenCalledWith(`https://t.me/KeenOperatorBot?start=${CODE}`);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(clearFragment).not.toHaveBeenCalled();
  });
  it("pairs this browser: posts code and language, stores the key, clears the fragment, names the station", async () => {
    const { fetchFn, storage, clearFragment } = setup(`#c=${CODE}`, undefined, "hi");
    fireEvent.click(screen.getByRole("button", { name: "इस ब्राउज़र का इस्तेमाल करें" }));
    await waitFor(() => expect(message(/Amma/).textContent).toContain("Amma"));
    await waitFor(() => expect(announced()).toContain("Amma"));
    const [url, init] = (fetchFn as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/pair");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ code: CODE, lang: "hi" });
    expect(loadGuardian(storage, STATION)).toMatchObject({ gid: "guardian0001", guardianKey: GOOD.guardianKey, nickname: "Amma" });
    expect(storage.getItem(guardianKeyName(STATION))).not.toBeNull();
    expect(clearFragment).toHaveBeenCalledTimes(1);
  });
  it("after pairing this browser, offers one primary link to the séance standby in the same tab, and none before or on errors (Bug 4)", async () => {
    setup(`#c=${CODE}`);
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Use this browser" }));
    await waitFor(() => expect(message(/You are paired with Amma/)).toBeTruthy());
    const link = screen.getByRole("link", { name: "Wait for calls here" });
    expect(link.getAttribute("href")).toBe("/seance");
    expect(link.getAttribute("target")).toBeNull();
    expect(link.className).toContain("btn-plate");
    expect(Number.parseInt((link as HTMLElement).style.minHeight, 10)).toBeGreaterThanOrEqual(64);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    await waitFor(() => expect(announced()).toContain("Amma"));
  });
  it("shows no séance link on errors or without a code (Bug 4)", async () => {
    setup(`#c=${CODE}`, vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ ok: false, error: "x" }), { status: 410 })));
    fireEvent.click(screen.getByRole("button", { name: "Use this browser" }));
    await waitFor(() => expect(message(/no longer valid/)).toBeTruthy());
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();
    setup("");
    expect(screen.queryByRole("link")).toBeNull();
  });
  it("keeps saying who you are paired with after the code has been cleared from the address bar (the page reads the hash once)", async () => {
    window.history.replaceState(null, "", `/pair#c=${CODE}`);
    const storage = memoryStorage();
    render(<I18nProvider lang="en"><Announcer /><PairPage fetchFn={vi.fn<typeof fetch>(async () => new Response(JSON.stringify(GOOD)))} storage={storage} /></I18nProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Use this browser" }));
    await waitFor(() => expect(message(/You are paired with Amma/)).toBeTruthy());
    expect(window.location.hash).toBe("");
    expect(screen.queryByText(/no pairing code/, IGNORE)).toBeNull();
    window.history.replaceState(null, "", "/");
  });
  it.each([[410, "This code is no longer valid"], [409, "already used"], [429, "Too many tries"], [500, "could not be reached"]])(
    "shows a calm message for HTTP %i and stores nothing", async (status, text) => {
      const { storage, clearFragment } = setup(`#c=${CODE}`, vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ ok: false, error: "x" }), { status })));
      fireEvent.click(screen.getByRole("button", { name: "Use this browser" }));
      await waitFor(() => expect(message(new RegExp(text)).textContent).toContain(text));
      await waitFor(() => expect(announced()).toContain(text));
      expect(storage.length).toBe(0);
      expect(clearFragment).not.toHaveBeenCalled();
    });
  it("shows the network message when fetch throws, and lets the user try again", async () => {
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(new Response(JSON.stringify(GOOD)));
    setup(`#c=${CODE}`, fetchFn);
    fireEvent.click(screen.getByRole("button", { name: "Use this browser" }));
    await waitFor(() => expect(message(/could not be reached/)).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Use this browser" }));
    await waitFor(() => expect(message(/Amma/)).toBeTruthy());
  });
  it("shows a calm message and no actions when the link has no usable code", () => {
    for (const hash of ["", "#", "#c=", "#c=has space", "#x=1", `#c=${"a".repeat(65)}`]) {
      cleanup();
      const { fetchFn } = setup(hash);
      expect(screen.queryByRole("button")).toBeNull();
      expect(message(/no pairing code/)).toBeTruthy();
      expect(fetchFn).not.toHaveBeenCalled();
    }
  });
  it("is built for assistive technology: one h1 that takes focus, labelled buttons at least 64 px high, one polite live region (the Announcer)", () => {
    setup(`#c=${CODE}`);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(document.activeElement).toBe(heading);
    expect(screen.getAllByRole("heading")).toHaveLength(1);
    for (const button of screen.getAllByRole("button")) {
      expect(button.getAttribute("type")).toBe("button");
      expect(Number.parseInt((button as HTMLElement).style.minHeight, 10)).toBeGreaterThanOrEqual(64);
      expect(button.textContent?.trim().length).toBeGreaterThan(0);
    }
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").hasAttribute("data-announcer")).toBe(true);
    expect(screen.getByRole("main")).toBeTruthy();
  });
});
