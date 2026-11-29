import { describe, expect, it } from "vitest";
import { Driver, OTHER, SELF, SID, T0, TG, alertMsg, kinds, snapshot, utter, verdictMsg } from "./test-helpers.ts";
const live = (): Driver => { const d = new Driver(); d.open(); d.server(snapshot()); return d; };
describe("snapshot (seance-view R3.5, R6.1)", () => {
  it("merges utterances, replaces risk and explanation, and sets the call's own facts", () => {
    const d = new Driver();
    d.open();
    d.server(snapshot({ verdict: { stage: 2, risk: 35, cutIn: false, keen: false, explanation: ["explain.signal.accusation"], signalTypes: [] },
      utterances: [{ type: "utterance", id: "u1", t: 1, text: "hello 9876543210" }] }), 50);
    expect(d.state).toMatchObject({ mode: "live", nickname: "Amma", selfGid: SELF, expiresAt: T0 + 3_600_000, displayedStage: 2, risk: 35, explanation: ["explain.signal.accusation"], lastUpdateAt: T0 + 50 });
    expect(d.state.lines.map((l) => l.text)).toEqual(["hello [NUM]"]);
    d.server(snapshot({ utterances: [{ type: "utterance", id: "u1", t: 1, text: "again" }, { type: "utterance", id: "u2", t: 2, text: "next" }] }));
    expect(d.state.lines.map((l) => l.id)).toEqual(["u1", "u2"]);
    expect(d.state.lines[0]?.text).toBe("hello [NUM]");
  });
  it("builds one jack per guardian: seance jacks are lit when reachable, the telegram one is not, and self is marked", () => {
    expect(live().state.jacks).toEqual([
      { gid: TG, channel: "telegram", joined: false, self: false },
      { gid: SELF, channel: "seance", joined: true, self: true },
      { gid: OTHER, channel: "seance", joined: false, self: false },
    ]);
  });
  it("presence changes the jacks", () => {
    const d = live();
    d.server({ type: "presence", gid: OTHER, channel: "seance", state: "joined" });
    expect(d.state.jacks.find((j) => j.gid === OTHER)?.joined).toBe(true);
    d.server({ type: "presence", gid: OTHER, channel: "seance", state: "left" });
    expect(d.state.jacks.find((j) => j.gid === OTHER)?.joined).toBe(false);
    d.server({ type: "presence", gid: "newguardian1", channel: "telegram", state: "paired" });
    expect(d.state.jacks).toHaveLength(4);
    d.server({ type: "presence", gid: TG, channel: "telegram", state: "unpaired" });
    expect(d.state.jacks.map((j) => j.gid)).not.toContain(TG);
  });
});
describe("stage and the keen (R4.2, 8.1)", () => {
  it("the displayed stage is the maximum seen, and a lower verdict still replaces the risk", () => {
    const d = live();
    d.server(verdictMsg(4, 60));
    d.server(verdictMsg(2, 20));
    expect(d.state.displayedStage).toBe(4);
    expect(d.state.risk).toBe(20);
  });
  it("persists numbers when the stage changes, and not when it does not", () => {
    const d = live();
    const first = d.server(verdictMsg(3, 55));
    expect(first).toContainEqual({ kind: "persist", snapshot: { sessionId: SID, displayedStage: 3, hangupLastSentAt: null, ackedAlertIds: [] } });
    expect(kinds(d.server(verdictMsg(3, 56)))).not.toContain("persist");
  });
  it("a keen verdict or a stage-5 alert emits one keen effect", () => {
    const d = live();
    expect(kinds(d.server(verdictMsg(5, 90)))).toContain("keen");
    expect(kinds(d.server(alertMsg("a5", 5)))).not.toContain("keen");
    const e = live();
    expect(kinds(e.server(alertMsg("a5", 5)))).toContain("keen");
    const f = live();
    expect(kinds(f.server(verdictMsg(3, 72, true)))).toContain("keen");
  });
});
describe("taar banner and ack (R6.3, R6.4)", () => {
  it("sets the banner, acks only after it is rendered and only once per alert", () => {
    const d = live();
    expect(kinds(d.server(alertMsg("al1", 3)))).not.toContain("send");
    expect(d.state.taar).toEqual({ alertId: "al1", stage: 3 });
    const acked = d.send({ kind: "banner_rendered", alertId: "al1" });
    expect(acked).toContainEqual({ kind: "send", message: { type: "ack", id: "id0", ref: "al1" } });
    expect(kinds(d.send({ kind: "banner_rendered", alertId: "al1" }))).not.toContain("send");
  });
  it("ignores a render report for an alert that is not on screen", () => {
    const d = live();
    d.server(alertMsg("al1", 3));
    expect(kinds(d.send({ kind: "banner_rendered", alertId: "other" }))).not.toContain("send");
  });
  it("a banner is replaced only by a higher stage and never dismisses itself", () => {
    const d = live();
    d.server(alertMsg("al4", 4));
    d.server(alertMsg("al3", 3));
    expect(d.state.taar?.alertId).toBe("al4");
    d.server(alertMsg("al5", 5));
    expect(d.state.taar?.alertId).toBe("al5");
    d.send({ kind: "tick" }, 120_000);
    expect(d.state.taar?.alertId).toBe("al5");
  });
  it("a risk-only taar below stage 3 is shown at its real stage and lights no lamp above it (L1)", () => {
    for (const stage of [0, 1, 2] as const) {
      const d = live();
      d.server(verdictMsg(stage, 55));
      d.server(alertMsg("al1", stage));
      expect(d.state.taar, `stage ${stage}`).toEqual({ alertId: "al1", stage });
      expect(d.state.displayedStage, `stage ${stage}`).toBe(stage);
      expect(kinds(d.send({ kind: "banner_rendered", alertId: "al1" }))).toContain("send");
    }
  });
  it("an alert raises the displayed stage", () => {
    const d = live();
    d.server(alertMsg("al4", 4));
    expect(d.state.displayedStage).toBe(4);
  });
});
describe("connection (R3.3 to R3.5, R9.4)", () => {
  it("closing with 4003 is unpaired, clears the token and ignores later events", () => {
    const d = live();
    d.server(utter("u1", 1, "hello"));
    const effects = d.drop(4003);
    expect(d.state.end).toBe("unpaired");
    expect(kinds(effects)).toContain("clear_token");
    expect(d.state.lines).toEqual([]);
    d.server(utter("u2", 2, "more"));
    d.open();
    expect(d.state.lines).toEqual([]);
    expect(d.state.end).toBe("unpaired");
  });
  it("keeps the last state on screen while reconnecting", () => {
    const d = live();
    d.server(utter("u1", 1, "hello"));
    d.drop(1006, 1000);
    expect(d.state).toMatchObject({ conn: "reconnecting", downSince: T0 + 1000 });
    expect(d.state.lines).toHaveLength(1);
  });
  it("asks the status route once after 3 closes in a row, and again only after a new outage", () => {
    const d = live();
    expect(kinds(d.drop(1006, 100))).not.toContain("check_status");
    expect(kinds(d.drop(1006, 1000))).not.toContain("check_status");
    expect(kinds(d.drop(1006, 2000))).toContain("check_status");
    expect(kinds(d.drop(1006, 4000))).not.toContain("check_status");
    d.open(8000);
    expect(d.state.failedConnects).toBe(0);
    d.drop(1006, 100);
    d.drop(1006, 1000);
    expect(kinds(d.drop(1006, 1000))).toContain("check_status");
  });
  it("asks once after 60 s without an open socket", () => {
    const d = live();
    d.drop(1006, 10);
    expect(kinds(d.send({ kind: "tick" }, 59_000))).not.toContain("check_status");
    expect(kinds(d.send({ kind: "tick" }, 2000))).toContain("check_status");
    expect(kinds(d.send({ kind: "tick" }, 5000))).not.toContain("check_status");
  });
  it("a failed status call holds the next ask for 15 s", () => {
    const d = live();
    d.drop(1006); d.drop(1006); d.drop(1006);
    d.send({ kind: "status", result: "failed" }, 100);
    expect(kinds(d.send({ kind: "tick" }, 1000))).not.toContain("check_status");
    expect(kinds(d.send({ kind: "tick" }, 15_000))).toContain("check_status");
  });
  it("status: ended and unauthorized end the page; live changes nothing", () => {
    const a = live(); a.drop(1006);
    a.send({ kind: "status", result: "live" });
    expect(a.state.end).toBeNull();
    a.send({ kind: "status", result: "ended" });
    expect(a.state.end).toBe("ended");
    const b = live(); b.drop(1006);
    expect(kinds(b.send({ kind: "status", result: "unauthorized" }))).toContain("clear_token");
    expect(b.state.end).toBe("expired");
  });
});
describe("ended states (R9.1, R9.2)", () => {
  it.each([["station", "ended"], ["expired", "ended"], ["replaced", "replaced"]] as const)("session_ended %s → %s: clears lines and token, then ignores events", (reason, end) => {
    const d = live();
    d.server(utter("u1", 1, "hello"));
    d.server(alertMsg("al3", 3));
    const effects = d.server({ type: "session_ended", reason });
    expect(d.state).toMatchObject({ end, lines: [], taar: null });
    expect(kinds(effects)).toContain("clear_token");
    d.server(utter("u2", 2, "after"));
    d.server(verdictMsg(5));
    expect(d.state.lines).toEqual([]);
    expect(d.state.end).toBe(end);
  });
});
describe("hang up (R7.2 to R7.4)", () => {
  it("does not send or record anything while the socket is not open", () => {
    const d = new Driver();
    expect(d.send({ kind: "hangup_pressed" })).toEqual([]);
    expect(d.state.hangup.status).toBe("idle");
  });
  it("sends one request, refuses a second inside 10 s, then seen on the station's ack", () => {
    const d = live();
    const sent = d.send({ kind: "hangup_pressed" }, 1000);
    expect(sent).toContainEqual({ kind: "send", message: { type: "hangup_request", id: "id0" } });
    expect(d.state.hangup.status).toBe("sent");
    expect(kinds(d.send({ kind: "hangup_pressed" }, 9_999))).toEqual([]);
    d.server({ type: "ack", ref: "id0" });
    expect(d.state.hangup.status).toBe("seen");
  });
  it("is unconfirmed after 10 s without an ack, and persists the send time", () => {
    const d = live();
    const sent = d.send({ kind: "hangup_pressed" }, 1000);
    expect(sent).toContainEqual({ kind: "persist", snapshot: { sessionId: SID, displayedStage: 0, hangupLastSentAt: T0 + 1000, ackedAlertIds: [] } });
    d.send({ kind: "tick" }, 10_000);
    expect(d.state.hangup.status).toBe("unconfirmed");
  });
});
describe("restored (R4.2)", () => {
  it("seeds the stage, the cooldown and the acked ids, and never lowers the stage", () => {
    const d = new Driver();
    d.send({ kind: "restored", snapshot: { sessionId: SID, displayedStage: 4, hangupLastSentAt: T0 - 2000, ackedAlertIds: ["old"] } });
    expect(d.state).toMatchObject({ displayedStage: 4, ackedAlertIds: ["old"] });
    d.open();
    expect(kinds(d.send({ kind: "hangup_pressed" }))).toEqual([]);
    d.server(verdictMsg(1));
    expect(d.state.displayedStage).toBe(4);
    d.send({ kind: "restored", snapshot: null });
    expect(d.state.displayedStage).toBe(4);
  });
  it("ignores a snapshot that belongs to another session", () => {
    const d = new Driver();
    d.send({ kind: "restored", snapshot: { sessionId: "ponmlkjihgfedcba", displayedStage: 5, hangupLastSentAt: null, ackedAlertIds: [] } });
    expect(d.state.displayedStage).toBe(0);
  });
  it("does not ack an alert that was acked before the reload", () => {
    const d = new Driver();
    d.send({ kind: "restored", snapshot: { sessionId: SID, displayedStage: 3, hangupLastSentAt: null, ackedAlertIds: ["al1"] } });
    d.open(); d.server(snapshot());
    d.server(alertMsg("al1", 3));
    expect(kinds(d.send({ kind: "banner_rendered", alertId: "al1" }))).not.toContain("send");
  });
});
