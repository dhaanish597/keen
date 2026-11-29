import { describe, expect, it } from "vitest";
import {
  HANGUP_ACK_WAIT_MS, HANGUP_COOLDOWN_MS, IDLE_GATE, hangupAck, hangupAvailability, hangupTick, pressHangup, restoreGate,
} from "./hangup-gate.ts";
describe("hang-up gate (seance-view R7.2 to R7.4)", () => {
  it("uses 10 s for both the cooldown and the wait for an ack", () => {
    expect(HANGUP_COOLDOWN_MS).toBe(10_000);
    expect(HANGUP_ACK_WAIT_MS).toBe(10_000);
  });
  it("the first press while open sends once and records the reference", () => {
    const out = pressHangup(IDLE_GATE, 5000, true, "r1");
    expect(out.send).toBe(true);
    expect(out.gate).toEqual({ lastSentAt: 5000, ref: "r1", status: "sent" });
  });
  it("a second press at 9,999 ms is refused and a press at 10,000 ms is sent", () => {
    const first = pressHangup(IDLE_GATE, 5000, true, "r1").gate;
    const early = pressHangup(first, 5000 + 9_999, true, "r2");
    expect(early).toEqual({ gate: first, send: false });
    const later = pressHangup(first, 5000 + 10_000, true, "r2");
    expect(later.send).toBe(true);
    expect(later.gate).toEqual({ lastSentAt: 15_000, ref: "r2", status: "sent" });
  });
  it("a closed socket never sends and never records a send", () => {
    expect(pressHangup(IDLE_GATE, 1000, false, "r1")).toEqual({ gate: IDLE_GATE, send: false });
  });
  it("an ack for the current reference turns sent into seen; other references are ignored", () => {
    const sent = pressHangup(IDLE_GATE, 0, true, "r1").gate;
    expect(hangupAck(sent, "other").status).toBe("sent");
    expect(hangupAck(sent, "r1")).toEqual({ ...sent, status: "seen" });
  });
  it("a late ack still turns unconfirmed into seen", () => {
    const sent = pressHangup(IDLE_GATE, 0, true, "r1").gate;
    const late = hangupTick(sent, HANGUP_ACK_WAIT_MS);
    expect(late.status).toBe("unconfirmed");
    expect(hangupAck(late, "r1").status).toBe("seen");
  });
  it("ten seconds without an ack is unconfirmed; 9,999 ms is still sent", () => {
    const sent = pressHangup(IDLE_GATE, 100, true, "r1").gate;
    expect(hangupTick(sent, 100 + 9_999).status).toBe("sent");
    expect(hangupTick(sent, 100 + 10_000).status).toBe("unconfirmed");
  });
  it("tick leaves idle, seen and unconfirmed gates alone", () => {
    expect(hangupTick(IDLE_GATE, 99_999)).toBe(IDLE_GATE);
    const seen = hangupAck(pressHangup(IDLE_GATE, 0, true, "r1").gate, "r1");
    expect(hangupTick(seen, 99_999)).toBe(seen);
  });
  it("a reload keeps the cooldown but not the status", () => {
    const restored = restoreGate(5000);
    expect(restored).toEqual({ lastSentAt: 5000, ref: null, status: "idle" });
    expect(pressHangup(restored, 5000 + 9_999, true, "r2").send).toBe(false);
    expect(pressHangup(restored, 5000 + 10_000, true, "r2").send).toBe(true);
    expect(restoreGate(null)).toEqual(IDLE_GATE);
  });
  it("availability: offline first, then wait inside the cooldown, otherwise ready", () => {
    const sent = pressHangup(IDLE_GATE, 0, true, "r1").gate;
    expect(hangupAvailability(sent, 100, false)).toBe("offline");
    expect(hangupAvailability(sent, 100, true)).toBe("wait");
    expect(hangupAvailability(sent, 10_000, true)).toBe("ready");
    expect(hangupAvailability(IDLE_GATE, 0, true)).toBe("ready");
  });
  it("a press with a clock that went backwards is treated as inside the cooldown", () => {
    const sent = pressHangup(IDLE_GATE, 50_000, true, "r1").gate;
    expect(pressHangup(sent, 40_000, true, "r2").send).toBe(false);
  });
});
