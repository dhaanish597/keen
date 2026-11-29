import { describe, expect, it } from "vitest";
import { Harness, T0, se, sends, sock, tg } from "./helpers.ts";
function live(guardians = [tg(1), se(2)]): Harness {
  const h = new Harness();
  h.init(guardians);
  h.connect(sock("st1", "station"));
  return h;
}
const taars = (effects: readonly { kind: string }[]): { kind: string; gid?: string; stage?: number; alertId?: string }[] =>
  effects.filter((e) => e.kind === "telegram_taar");
describe("alert gate (R10.1 to R10.3, R10.5)", () => {
  it("leading alert: one alert on every reachable channel, same alertId, stage and label", () => {
    const h = live([tg(1)]);
    h.connect(sock("g1", "guardian", tg(1).gid));
    const effects = h.alert(3);
    const socketAlert = sends(effects, { gid: tg(1).gid }) as { alertId: string; stage: number; labelKey: string }[];
    expect(socketAlert).toHaveLength(1);
    expect(socketAlert[0]).toMatchObject({ type: "alert", stage: 3, labelKey: "stage.3.plain" });
    const [taar] = taars(effects);
    expect(taar).toMatchObject({ gid: tg(1).gid, stage: 3, alertId: socketAlert[0]?.alertId });
  });
  it("sends Telegram effects after every socket effect (R10.6)", () => {
    const h = live([tg(1), se(2)]);
    h.connect(sock("g2", "guardian", se(2).gid));
    const kinds = h.alert(3).map((e) => e.kind);
    const firstTaar = kinds.indexOf("telegram_taar");
    expect(firstTaar).toBeGreaterThan(-1);
    expect(kinds.slice(firstTaar).every((k) => k === "telegram_taar")).toBe(true);
  });
  it("suppresses a second crossing inside 60 s and records the higher stage", () => {
    const h = live([tg(1)]);
    h.alert(3);
    h.at(10_000);
    expect(taars(h.alert(4))).toEqual([]);
    expect(h.state?.guardians[0]?.pendingStage).toBe(4);
    expect(h.state?.highestCrossedStage).toBe(4);
  });
  it("trailing alert at the window end carries the highest stage crossed", () => {
    const h = live([tg(1)]);
    h.alert(3);
    h.at(10_000);
    h.alert(4);
    h.at(20_000);
    h.alert(5);
    expect(h.alarmAt).toBe(T0 + 60_000);
    h.at(60_000);
    const [taar] = taars(h.alarm());
    expect(taar).toMatchObject({ gid: tg(1).gid, stage: 5 });
    expect(h.alertsFor(tg(1).gid).map((a) => a.stage)).toEqual([3, 5]);
  });
  it("resends an unconfirmed alert once per stage, and not again", () => {
    const h = live([tg(1)]);
    h.alert(3);
    h.at(60_000);
    expect(taars(h.alarm())).toHaveLength(1);
    expect(h.alarmAt).toBe(T0 + 3_600_000); // nothing more owed: the next wake-up is the expiry
    h.at(120_000);
    expect(taars(h.alarm())).toHaveLength(0);
  });
  it("a higher stage after a resend gets its own single resend", () => {
    const h = live([tg(1)]);
    h.alert(3);
    h.at(60_000);
    h.alarm();
    h.at(70_000);
    h.alert(5);
    h.at(120_000);
    expect(taars(h.alarm()).map((e) => e.stage)).toEqual([5]);
    h.at(180_000);
    expect(taars(h.alarm()).map((e) => e.stage)).toEqual([5]);
    h.at(240_000);
    expect(taars(h.alarm())).toEqual([]);
  });
  it("a confirmed alert is not resent", () => {
    const h = live([tg(1)]);
    const [taar] = taars(h.alert(3));
    h.step({ kind: "telegram_result", gid: tg(1).gid, alertId: taar?.alertId as string, ok: true });
    h.at(60_000);
    expect(taars(h.alarm())).toEqual([]);
  });
  it("skips a guardian with no reachable channel, and never loops on the alarm", () => {
    const h = live([tg(1), se(2)]);
    const effects = h.alert(3);
    expect(sends(effects, { gid: se(2).gid })).toEqual([]);
    expect(h.alertsFor(se(2).gid)).toEqual([]);
    expect(h.state?.guardians[1]?.lastAlertAt).toBeNull();
  });
  it("a séance guardian who opens the page after a crossing gets an alert at once (R10.5)", () => {
    const h = live([tg(1), se(2)]);
    h.alert(4);
    h.at(5_000);
    const effects = h.connect(sock("g2", "guardian", se(2).gid));
    const alerts = sends(effects, { gid: se(2).gid }) as { type: string; stage: number }[];
    expect(alerts.filter((m) => m.type === "alert").map((m) => m.stage)).toEqual([4]);
    expect(taars(effects)).toEqual([]);
  });
  it("a guardian paired mid-call gets an alert at once, and nobody else gets a second one (R10.5)", () => {
    const h = live([tg(1)]);
    h.alert(3);
    h.at(5_000);
    const effects = h.step({ kind: "add_guardian", guardian: tg(3) });
    expect(taars(effects).map((e) => e.gid)).toEqual([tg(3).gid]);
  });
  it("a connect before any crossing sends no alert", () => {
    const h = live([se(2)]);
    const effects = h.connect(sock("g2", "guardian", se(2).gid));
    expect((sends(effects, { gid: se(2).gid }) as { type: string }[]).filter((m) => m.type === "alert")).toEqual([]);
  });
  it("sets the alarm to the session expiry when nothing is pending", () => {
    const h = live([tg(1)]);
    expect(h.alarmAt).toBe(T0 + 3_600_000);
  });
  it("a risk-only alert below stage 3 is a crossing like any other: one alert, with its real stage (L1)", () => {
    const h = live([tg(1)]);
    const effects = h.alert(2);
    expect(taars(effects)).toMatchObject([{ gid: tg(1).gid, stage: 2 }]);
    expect(h.state?.highestCrossedStage).toBe(2);
  });
  it("a guardian who joins after a stage 0 crossing still gets an alert, with the neutral label (R10.5)", () => {
    const h = live([se(2)]);
    h.alert(0);
    const alerts = sends(h.connect(sock("g2", "guardian", se(2).gid)), { gid: se(2).gid }) as { type: string; stage: number; labelKey: string }[];
    expect(alerts.filter((m) => m.type === "alert")).toMatchObject([{ stage: 0, labelKey: "taar.label.risk" }]);
  });
  it("a later alert in the window records its stage, and the trailing alert carries the highest one", () => {
    const h = live([tg(1)]);
    h.alert(0);
    h.at(10_000);
    h.alert(2);
    h.at(60_000);
    expect(taars(h.alarm()).map((e) => e.stage)).toEqual([2]);
    expect(h.alertsFor(tg(1).gid).map((a) => a.stage)).toEqual([0, 2]);
  });
  it("an unconfirmed stage 0 alert is resent once", () => {
    const h = live([tg(1)]);
    h.alert(0);
    h.at(60_000);
    expect(taars(h.alarm()).map((e) => e.stage)).toEqual([0]);
    h.at(120_000);
    expect(taars(h.alarm())).toEqual([]);
  });
  it("rejects an alert outside stages 0 to 5 as a bad message", () => {
    const h = live([tg(1)]);
    const effects = h.send("st1", { type: "alert", id: "a", event: "taar", stage: 6 });
    expect(taars(effects)).toEqual([]);
    expect(sends(effects, { socket: "st1" })).toEqual([{ type: "error", code: "bad_message" }]);
  });
});
