import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AppProviders } from "../AppProviders.tsx";
import { createSettingsStore } from "../settings/settings-store.ts";
import { PairStep, type PairStepProps } from "./PairStep.tsx";
import { qrMatrix } from "./QrCode.tsx";
import { STATION_KEY } from "./stations-client.ts";
const memory = (): Storage => {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null, key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => void data.delete(k), setItem: (k, v) => void data.set(k, v) };
};
const STATION = { stationId: "s".repeat(16), credential: "cred-1", nickname: "Amma", lang: "en" };
const code = (n: number, expiresAt = 9e15) => ({ ok: true, code: `c${n}`, pairUrl: `https://keen.test/pair#c=c${n}`, telegramUrl: `https://t.me/KeenOperatorBot?start=c${n}`, expiresAt });
const guardian = (channel: "telegram" | "seance", gid = "aaaaaaaaaaaa") => ({ gid, channel, createdAt: Date.UTC(2026, 10, 28) });
type Router = { codes: ReturnType<typeof code>[]; guardians: ReturnType<typeof guardian>[]; calls: string[] };
function router(r: Router): typeof fetch {
  return (async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    r.calls.push(`${method} ${url}`);
    if (url.endsWith("/pairing-codes")) return new Response(JSON.stringify(r.codes.shift() ?? code(99)));
    if (method === "DELETE") { r.guardians.splice(0, 1); return new Response(JSON.stringify({ ok: true })); }
    return new Response(JSON.stringify({ ok: true, stationId: STATION.stationId, nickname: "Amma", lang: "en", guardians: r.guardians }));
  }) as typeof fetch;
}
function show(over: Partial<PairStepProps> = {}, r: Router = { codes: [code(1)], guardians: [], calls: [] }, withStation = true) {
  const storage = memory();
  if (withStation) storage.setItem(STATION_KEY, JSON.stringify(STATION));
  const props: PairStepProps = { fetchFn: router(r), storage, onNext: vi.fn(), onSkip: vi.fn(), now: () => 1_000, ...over };
  return { ...render(<AppProviders store={createSettingsStore(memory())}><PairStep {...props} /></AppProviders>), props, r };
}
/** Reads the drawn modules back out of the SVG, so the test checks what a camera would see. */
function drawn(): boolean[][] {
  const d = document.querySelector("svg[role=img] path")?.getAttribute("d") ?? "";
  const cells = [...d.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
  const size = Math.max(...cells.flat()) + 1;
  const grid = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  for (const [x, y] of cells) (grid[y] as boolean[])[x] = true;
  return grid;
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
describe("PairStep (R2.4)", () => {
  it("draws a QR code that encodes the fresh pairUrl, and the Telegram link", async () => {
    show();
    await screen.findByRole("img", { name: "QR code for the pairing link" });
    expect(drawn()).toEqual(qrMatrix("https://keen.test/pair#c=c1").map((row) => [...row]));
    expect(drawn()).not.toEqual(qrMatrix("https://keen.test/pair#c=c2").map((row) => [...row]));
    expect(screen.getByRole("link", { name: "Open in Telegram" }).getAttribute("href")).toBe("https://t.me/KeenOperatorBot?start=c1");
  });
  it("shares the link with the system share sheet when there is one, else copies it", async () => {
    const share = vi.fn(async () => undefined);
    show({ share });
    await screen.findByRole("img");
    fireEvent.click(screen.getByRole("button", { name: "Share link" }));
    expect(share).toHaveBeenCalledWith({ title: "Pair with my Keen station", url: "https://keen.test/pair#c=c1" });
    cleanup();
    const copy = vi.fn(async () => undefined);
    show({ share: null, copy });
    await screen.findByRole("img");
    fireEvent.click(screen.getByRole("button", { name: "Share link" }));
    await screen.findByText("Link copied.");
    expect(copy).toHaveBeenCalledWith("https://keen.test/pair#c=c1");
  });
  it("lists the paired guardians by channel and date, without names", async () => {
    show({}, { codes: [code(1)], guardians: [guardian("telegram"), guardian("seance", "bbbbbbbbbbbb")], calls: [] });
    const list = await screen.findByRole("list", { name: "Family paired" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain("Telegram");
    expect(items[0]?.textContent).toMatch(/2026/);
    expect(items[1]?.textContent).toContain("Browser page");
    expect(list.textContent).not.toMatch(/aaaaaaaaaaaa|Amma/);
  });
  it("unpairs only after a confirmation, then refreshes the list", async () => {
    const r: Router = { codes: [code(1)], guardians: [guardian("telegram")], calls: [] };
    show({}, r);
    await screen.findByRole("list", { name: "Family paired" });
    fireEvent.click(screen.getByRole("button", { name: "Unpair" }));
    expect(r.calls.some((c) => c.startsWith("DELETE"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(r.calls.some((c) => c.startsWith("DELETE"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Unpair" }));
    expect(screen.getByText("Stop sending alerts to this family member?")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Yes, unpair" }));
    await waitFor(() => expect(r.calls).toContain("DELETE /api/stations/me/guardians/aaaaaaaaaaaa"));
    await screen.findByText("Nobody has paired yet.");
  });
  it("replaces an expired code on request", async () => {
    const r: Router = { codes: [code(1, 5_000), code(2)], guardians: [], calls: [] };
    show({ now: () => 10_000 }, r);
    await screen.findByText("This code has expired.");
    fireEvent.click(screen.getByRole("button", { name: "Get a new code" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Open in Telegram" }).getAttribute("href")).toContain("start=c2"));
    expect(screen.queryByText("This code has expired.")).toBeNull();
  });
  it("adds a gentle note when no paired guardian uses Telegram", async () => {
    show({}, { codes: [code(1)], guardians: [guardian("seance")], calls: [] });
    await screen.findByRole("list", { name: "Family paired" });
    expect(screen.getByText(/Nobody has paired with Telegram yet/)).toBeDefined();
    cleanup();
    show({}, { codes: [code(1)], guardians: [guardian("telegram")], calls: [] });
    await screen.findByRole("list", { name: "Family paired" });
    expect(screen.queryByText(/Nobody has paired with Telegram yet/)).toBeNull();
  });
  it("asks for a station name first when there is no station, and makes no calls", () => {
    const r: Router = { codes: [], guardians: [], calls: [] };
    show({}, r, false);
    expect(screen.getByText("Set up the station name first, so family can pair.")).toBeDefined();
    expect(r.calls).toEqual([]);
  });
  it("says so calmly when the family service cannot be reached, and offers another try", async () => {
    show({ fetchFn: (async () => { throw new TypeError("offline"); }) as typeof fetch });
    await screen.findByText("We could not reach the family service just now.");
    expect(screen.getByRole("button", { name: "Get a new code" })).toBeDefined();
  });
  it("moves on with Next and can be skipped", async () => {
    const { props } = show();
    await screen.findByRole("img");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(props.onNext).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(props.onSkip).toHaveBeenCalledTimes(1);
  });
});
