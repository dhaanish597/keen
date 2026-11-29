import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Announcer } from "../../a11y/Announcer.tsx";
import { AppProviders } from "../../AppProviders.tsx";
import { createSettingsStore } from "../../settings/settings-store.ts";
import { FakeWebSocket } from "../../switchboard/fake-websocket.ts";
import { saveGuardian } from "../../switchboard/guardian-store.ts";
import { resetDemoPersist } from "../core/persist.ts";
import { resetDemoTokens } from "../token-store.ts";
import { SeancePage } from "./SeancePage.tsx";
const SID = "abcdefghijklmnop";
const GID = "selfguardian";
const T0 = 1_800_000_000_000;
const verdict = (stage: number, risk: number, keen = stage === 5) => ({ stage, risk, cutIn: stage >= 3, keen, explanation: ["explain.signal.urgency_threat"], signalTypes: [] });
const snapshot = (over: Record<string, unknown> = {}, mode: "live" | "demo" = "live") => ({
  type: "snapshot", notified: false, verdict: null, utterances: [],
  guardians: [{ gid: "telegramguar", channel: "telegram", reachable: true }, { gid: GID, channel: "seance", reachable: true }],
  seance: { nickname: "Amma", mode, gid: GID, expiresAt: T0 + 3_600_000 }, ...over,
});
const ws = (): FakeWebSocket => FakeWebSocket.instances.at(-1) as FakeWebSocket;
function mount() {
  const store = createSettingsStore(window.localStorage);
  const utils = render(
    <AppProviders store={store}>
      <Announcer />
      <SeancePage sessionId={SID} token="v2.g.fake.token" seanceOptions={{ WebSocketCtor: FakeWebSocket as unknown as typeof WebSocket, fetchFn: vi.fn() as unknown as typeof fetch }} />
    </AppProviders>,
  );
  return { ...utils, store };
}
const announcer = () => document.querySelector("[data-announcer]") as HTMLElement;
const receive = (message: unknown) => act(() => { ws().receive(message); });
beforeEach(() => {
  vi.useFakeTimers({ now: T0 });
  FakeWebSocket.reset(); window.sessionStorage.clear(); window.localStorage.clear(); resetDemoTokens(); resetDemoPersist();
  window.history.replaceState(null, "", `/seance/${SID}#t=v2.g.fake.token`);
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
describe("SeancePage (seance-view R4 to R7, R10.3)", () => {
  it("says it is connecting before the first snapshot", () => {
    mount();
    expect(screen.getByText("Connecting to the call…")).toBeDefined();
  });
  it("shows the nickname, meter, risk, explanation, switchboard, transcript and privacy note from room data", () => {
    mount();
    act(() => { ws().open(); });
    receive(snapshot({ verdict: verdict(3, 62), utterances: [{ type: "utterance", id: "u1", t: 1, text: "keep this secret 9876543210" }] }));
    expect(screen.getByRole("heading", { level: 1, name: "Amma's call" })).toBeDefined();
    expect(screen.getByText("Stage 3 of 5")).toBeDefined();
    expect(screen.getByText("Risk 62 of 100")).toBeDefined();
    expect(screen.getByText("The caller is pushing to act fast.")).toBeDefined();
    expect(document.querySelector("[data-line-text]")?.textContent, "the number is a bar, with a hidden label").toBe("keep this secret hidden");
    expect(document.querySelector(".seance-redaction")?.getAttribute("data-token")).toBe("[NUM]");
    expect(screen.getByRole("heading", { name: "Family on the line" })).toBeDefined();
    expect(screen.getByText("Numbers are hidden. Everything here is deleted when the call ends.")).toBeDefined();
    expect(screen.getByRole("contentinfo")).toBeDefined();
  });
  it("has one polite live region, the Announcer, and says each stage change once (R6.1, R6.2)", () => {
    mount();
    act(() => { ws().open(); });
    receive(snapshot({ verdict: verdict(1, 20) }));
    expect(document.querySelectorAll('[aria-live], [role="status"], [role="log"]')).toHaveLength(1);
    expect(announcer().textContent).toBe("Stage 1 of 5: Claiming to be an official");
    act(() => { vi.advanceTimersByTime(1_001); });
    expect(announcer().textContent).toBe("");
    receive({ type: "verdict", id: "v2", at: 1, verdict: verdict(2, 40) });
    expect(announcer().textContent).toBe("Stage 2 of 5: Making accusations");
    receive({ type: "verdict", id: "v2b", at: 2, verdict: verdict(2, 41) });
    act(() => { vi.advanceTimersByTime(1_001); });
    expect(announcer().textContent).toBe("");
  });
  it("says the Hang up now status once when it changes, and the note itself is plain text", () => {
    mount();
    act(() => { ws().open(); });
    receive(snapshot());
    fireEvent.click(screen.getByRole("button", { name: "Hang up now" }));
    expect(announcer().textContent).toBe("Sent. Keen is asking Amma to hang up.");
    expect(screen.getByText("Sent. Keen is asking Amma to hang up.", { selector: "p:not([data-announcer])" }).getAttribute("role")).toBeNull();
  });
  it("labels a demo call as practice", () => {
    mount();
    act(() => { ws().open(); });
    receive(snapshot({}, "demo"));
    expect(screen.getByText("Practice call: this is a Replay, not a real call.")).toBeDefined();
  });
  it("shows the taar banner and acks it after it renders", () => {
    mount();
    act(() => { ws().open(); });
    receive(snapshot());
    receive({ type: "alert", alertId: "al1", stage: 3, labelKey: "stage.3.plain" });
    expect(screen.getByRole("alert").textContent).toBe("Taar. Amma. Stage 3: Told to keep it secret.");
    expect(ws().sent.filter((m) => m.includes('"ack"'))).toHaveLength(1);
  });
  it("Hang up now sends one request and shows seen on the station's ack", () => {
    mount();
    act(() => { ws().open(); });
    receive(snapshot());
    fireEvent.click(screen.getByRole("button", { name: "Hang up now" }));
    fireEvent.click(screen.getByRole("button", { name: "Hang up now" }));
    const requests = ws().sent.filter((m) => m.includes("hangup_request"));
    expect(requests).toHaveLength(1);
    expect(screen.getByText("Sent. Keen is asking Amma to hang up.", { selector: "p" })).toBeDefined();
    receive({ type: "ack", ref: (JSON.parse(requests[0] as string) as { id: string }).id });
    expect(screen.getByText("Keen showed Amma your message.", { selector: "p" })).toBeDefined();
    expect(announcer().textContent).toBe("Keen showed Amma your message.");
  });
  it("says the reconnecting note once, with the Hang up now note it brings, through the Announcer", () => {
    mount();
    expect(announcer().textContent).toBe("");
    act(() => { ws().open(); });
    receive(snapshot());
    act(() => { vi.advanceTimersByTime(1_001); });
    act(() => ws().drop(1006));
    expect(announcer().textContent).toMatch(/^Not connected right now, so this cannot be sent\. Reconnecting\. Last update .*\.$/);
    expect(screen.getByText(/Reconnecting\. Last update/, { selector: "p" }).getAttribute("role")).toBeNull();
  });
  it("keeps the last state and shows the reconnecting note with the last update time", () => {
    mount();
    act(() => { ws().open(); });
    receive(snapshot({ utterances: [{ type: "utterance", id: "u1", t: 1, text: "hello there" }] }));
    act(() => ws().drop(1006));
    expect(screen.getByText(/Reconnecting\. Last update/, { selector: "p" })).toBeDefined();
    expect(screen.getByText("hello there")).toBeDefined();
    expect(screen.getByRole("button", { name: "Hang up now" }).getAttribute("aria-disabled")).toBe("true");
  });
  it("opens the keen card at stage 5; its Hang up now shares the page's single 10 s gate", () => {
    mount();
    act(() => { ws().open(); });
    receive(snapshot());
    fireEvent.click(screen.getByRole("button", { name: "Hang up now" }));
    receive({ type: "verdict", id: "v5", at: 1, verdict: verdict(5, 95) });
    const card = screen.getByRole("alertdialog");
    expect(within(card).getByRole("heading", { name: "Amma's call sounds like a scam." })).toBeDefined();
    fireEvent.click(within(card).getByRole("button", { name: "Hang up now" }));
    expect(ws().sent.filter((m) => m.includes("hangup_request"))).toHaveLength(1);
    expect(within(card).getByText("Sent. Keen is asking Amma to hang up.")).toBeDefined();
    expect(card.querySelectorAll('[aria-live], [role="status"], [role="log"]')).toHaveLength(0);
    expect(announcer().textContent, "the card repeats nothing: only the stage change was spoken").toBe("Stage 5 of 5: Asking for money or codes");
  });
  it("the keen card closes only after the 2 s hold, and never by itself", () => {
    mount();
    act(() => { ws().open(); });
    receive(snapshot({ verdict: verdict(5, 95) }));
    act(() => { vi.advanceTimersByTime(5 * 60_000); });
    expect(screen.getByRole("alertdialog")).toBeDefined();
    const hold = screen.getByRole("button", { name: "Hold to close if this is a false alarm" });
    fireEvent.pointerDown(hold, { pointerType: "touch" });
    act(() => { vi.advanceTimersByTime(2100); });
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
  it("the transcript underlines pressure phrases at stage 4 in the page too", () => {
    mount();
    act(() => { ws().open(); });
    receive(snapshot({ verdict: verdict(4, 60), utterances: [{ type: "utterance", id: "u1", t: 1, text: "you must act now sir" }] }));
    expect(document.querySelector("mark")?.textContent).toBe("act now");
  });
  it("draws the atmosphere behind the text plate, never inside it", () => {
    mount();
    act(() => { ws().open(); });
    receive(snapshot({ verdict: verdict(3, 60) }));
    expect(document.querySelectorAll("[data-layer]").length).toBe(3);
    expect(document.querySelector("[data-plate] [data-layer]")).toBeNull();
  });
  it("calm mode removes the layers and keeps the lamps", () => {
    const { store } = mount();
    act(() => { ws().open(); });
    receive(snapshot({ verdict: verdict(3, 60) }));
    act(() => store.update({ calm: true }));
    expect(document.querySelectorAll("[data-layer]").length).toBe(0);
    expect(document.querySelectorAll("[data-lamp]").length, "5 stage lamps and 2 guardian jacks").toBe(7);
  });
  it("session_ended shows the ended screen with the help footer and no hang-up button", () => {
    mount();
    act(() => { ws().open(); });
    receive(snapshot({ utterances: [{ type: "utterance", id: "u1", t: 1, text: "hello there" }] }));
    receive({ type: "session_ended", reason: "station" });
    expect(screen.getByRole("heading", { level: 1, name: "This call has ended" })).toBeDefined();
    expect(screen.getByText("Keen has deleted what it heard on this call.")).toBeDefined();
    expect(screen.queryByText("hello there")).toBeNull();
    expect(screen.queryByRole("button", { name: "Hang up now" })).toBeNull();
    expect(screen.getByRole("contentinfo")).toBeDefined();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(FakeWebSocket.instances).toHaveLength(1);
  });
  it("close code 4003 shows the unpaired screen and removes this station's stored key", () => {
    const stationId = "station000000001";
    saveGuardian(window.localStorage, { stationId, gid: GID, guardianKey: `v1.gk.${stationId}.${GID}.mac`, nickname: "Amma", lang: "en" });
    render(
      <AppProviders store={createSettingsStore(window.localStorage)}>
        <SeancePage sessionId={SID} token={`v2.g.${SID}.${stationId}.${GID}.zzz.macmacmac`} seanceOptions={{ WebSocketCtor: FakeWebSocket as unknown as typeof WebSocket, fetchFn: vi.fn() as unknown as typeof fetch }} />
      </AppProviders>,
    );
    act(() => ws().drop(4003));
    expect(screen.getByRole("heading", { level: 1, name: "No longer paired" })).toBeDefined();
    expect(window.localStorage.getItem(`keen.guardian.${stationId}`)).toBeNull();
  });
  it("the menu offers pairing only in a live call with no stored key for this guardian", () => {
    mount();
    act(() => { ws().open(); });
    receive(snapshot());
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByText(/Join future calls from this browser/)).toBeDefined();
  });
  it("the menu does not offer pairing when this browser already holds a key for this guardian", () => {
    saveGuardian(window.localStorage, { stationId: "station000000001", gid: GID, guardianKey: `v1.gk.station000000001.${GID}.mac`, nickname: "Amma", lang: "en" });
    mount();
    act(() => { ws().open(); });
    receive(snapshot());
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.queryByText(/Join future calls from this browser/)).toBeNull();
  });
});
