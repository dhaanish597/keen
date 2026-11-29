import { describe, expect, it } from "vitest";
import { VerdictSchema } from "../../src/api.ts";
import {
  ClientMessageSchema,
  alertLabelKey,
  MESSAGE_MAX_BYTES,
  RoomVerdictSchema,
  SeanceMetaSchema,
  ServerMessageSchema,
  toRoomVerdict,
} from "../../src/switchboard/room-messages.ts";
const verdict = VerdictSchema.parse({
  stage: 5, risk: 91, cutIn: true, keen: true, explanation: ["explain.combo.authority_payment"],
  signals: [{ type: "AUTHORITY_CLAIM", confidence: 0.9, source: "lexicon", evidence: "cyber crime branch", utteranceId: "u1" }],
});
const room = toRoomVerdict(verdict);
describe("RoomVerdictSchema (R9.2)", () => {
  it("accepts a pick of a real engine verdict, with signal types", () => {
    expect(RoomVerdictSchema.parse(room)).toEqual({
      stage: 5, risk: 91, cutIn: true, keen: true,
      explanation: ["explain.combo.authority_payment"], signalTypes: ["AUTHORITY_CLAIM"],
    });
  });
  it("rejects evidence fields", () => {
    expect(RoomVerdictSchema.safeParse({ ...room, signals: verdict.signals }).success).toBe(false);
    expect(RoomVerdictSchema.safeParse({ ...room, evidence: "x" }).success).toBe(false);
  });
  it("rejects an unknown signal type and a bad stage", () => {
    expect(RoomVerdictSchema.safeParse({ ...room, signalTypes: ["NOPE"] }).success).toBe(false);
    expect(RoomVerdictSchema.safeParse({ ...room, stage: 6 }).success).toBe(false);
  });
  it("fits well inside the message limit", () => {
    expect(JSON.stringify({ type: "verdict", id: "v1", verdict: room }).length).toBeLessThan(MESSAGE_MAX_BYTES);
  });
});
describe("ClientMessageSchema (R9.1)", () => {
  const ok: readonly unknown[] = [
    { type: "utterance", id: "u1", t: 12.5, text: "hello" },
    { type: "verdict", id: "v1", verdict: room },
    { type: "alert", id: "a1", event: "taar", stage: 3 },
    { type: "alert", id: "a2", event: "keen", stage: 5 },
    { type: "hangup_request", id: "h1" },
    { type: "ack", id: "k1", ref: "a1" },
    { type: "end_session", id: "e1" },
  ];
  it.each(ok)("parses %j", (message) => {
    expect(ClientMessageSchema.safeParse(message).success).toBe(true);
  });
  it("rejects unknown types, extra fields, long text and alerts outside stages 0 to 5", () => {
    expect(ClientMessageSchema.safeParse({ type: "nope", id: "x" }).success).toBe(false);
    expect(ClientMessageSchema.safeParse({ type: "hangup_request", id: "h", extra: 1 }).success).toBe(false);
    expect(ClientMessageSchema.safeParse({ type: "utterance", id: "u", t: 0, text: "a".repeat(501) }).success).toBe(false);
    expect(ClientMessageSchema.safeParse({ type: "alert", id: "a", event: "taar", stage: 6 }).success).toBe(false);
    expect(ClientMessageSchema.safeParse({ type: "alert", id: "a", event: "taar", stage: -1 }).success).toBe(false);
    expect(ClientMessageSchema.safeParse({ type: "alert", id: "a", event: "taar", stage: 2.5 }).success).toBe(false);
    expect(ClientMessageSchema.safeParse({ type: "alert", id: "a", event: "cut_in", stage: 3 }).success).toBe(false);
  });
});
describe("ServerMessageSchema (R9.5)", () => {
  const ok: readonly unknown[] = [
    { type: "utterance", id: "u1", t: 1, text: "hi" },
    { type: "verdict", id: "v1", at: 5, verdict: room },
    { type: "alert", alertId: "al1", stage: 3, labelKey: "stage.3.plain" },
    { type: "presence", gid: "abcdefghijkl", channel: "seance", state: "joined" },
    { type: "presence", gid: "abcdefghijkl", channel: "telegram", state: "unpaired" },
    { type: "guardian_notified", alertId: "al1", via: "telegram", at: 9 },
    { type: "hangup_request", id: "h1" },
    { type: "ack", ref: "h1" },
    { type: "snapshot", verdict: null, notified: false, utterances: [], guardians: [{ gid: "abcdefghijkl", channel: "telegram", reachable: true }] },
    { type: "session_ended", reason: "replaced" },
    { type: "error", code: "bad_message" },
  ];
  it.each(ok)("parses %j", (message) => {
    expect(ServerMessageSchema.safeParse(message).success).toBe(true);
  });
  it("caps the snapshot transcript at 50 and rejects a label that does not match the stage shape", () => {
    const utterances = Array.from({ length: 51 }, (_, i) => ({ type: "utterance", id: `u${i}`, t: i, text: "x" }));
    expect(ServerMessageSchema.safeParse({ type: "snapshot", verdict: null, notified: false, utterances, guardians: [] }).success).toBe(false);
    expect(ServerMessageSchema.safeParse({ type: "alert", alertId: "a", stage: 3, labelKey: "stage.9.plain" }).success).toBe(false);
  });
});
describe("SeanceMetaSchema and the guardian snapshot (seance-view R3.1)", () => {
  const meta = { nickname: "Amma", mode: "live", gid: "abcdefghijkl", expiresAt: 1_800_000_000_000 };
  it("parses nickname, mode, gid and expiry, and nothing else", () => {
    expect(SeanceMetaSchema.parse(meta)).toEqual(meta);
    expect(SeanceMetaSchema.safeParse({ ...meta, chatId: 5 }).success).toBe(false);
    expect(SeanceMetaSchema.safeParse({ ...meta, nickname: "" }).success).toBe(false);
    expect(SeanceMetaSchema.safeParse({ ...meta, nickname: "a".repeat(49) }).success).toBe(false);
    expect(SeanceMetaSchema.safeParse({ ...meta, mode: "other" }).success).toBe(false);
    expect(SeanceMetaSchema.safeParse({ ...meta, gid: "short" }).success).toBe(false);
    expect(SeanceMetaSchema.safeParse({ ...meta, expiresAt: -1 }).success).toBe(false);
  });
  it("a snapshot may carry seance, and still parses without it", () => {
    const base = { type: "snapshot", verdict: null, notified: false, utterances: [], guardians: [] };
    expect(ServerMessageSchema.safeParse({ ...base, seance: meta }).success).toBe(true);
    expect(ServerMessageSchema.safeParse(base).success).toBe(true);
    expect(ServerMessageSchema.safeParse({ ...base, seance: { ...meta, extra: 1 } }).success).toBe(false);
  });
});

describe("an alert carries the real stage and its own label (bugfix-taar-stage-label L1, R10, R11)", () => {
  const STAGES = [0, 1, 2, 3, 4, 5] as const;
  const expected = (stage: number): string => (stage === 0 ? "taar.label.risk" : `stage.${stage}.plain`);
  it.each(STAGES)("a client alert at stage %i parses", (stage) => {
    expect(ClientMessageSchema.safeParse({ type: "alert", id: "a", event: "taar", stage }).success).toBe(true);
  });
  it.each(STAGES)("a server alert at stage %i parses with its one label, and with no other", (stage) => {
    const alert = { type: "alert", alertId: "al1", stage, labelKey: expected(stage) };
    expect(ServerMessageSchema.safeParse(alert).success).toBe(true);
    for (const other of STAGES.filter((s) => s !== stage)) {
      expect(ServerMessageSchema.safeParse({ ...alert, labelKey: expected(other) }).success, `${stage} with ${expected(other)}`).toBe(false);
    }
  });
  it("alertLabelKey maps every stage to its plain label, and stage 0 to the neutral key", () => {
    expect(STAGES.map((s) => alertLabelKey(s))).toEqual(STAGES.map(expected));
  });
});
