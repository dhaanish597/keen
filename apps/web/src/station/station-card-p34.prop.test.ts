// P34 at the station level (bugfix-keen-card-self-close H1, the-keen R3): the keen card and the
// hang-up prompt close only when a hold completes, or when the user stops. A recogniser error, a
// reconnect, a tick or more speech never closes either of them.
import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import { SCAM_LINES, createWire } from "./test/wire.ts";
const FATAL = ["audio-capture", "not-allowed", "service-not-allowed", "language-not-supported"] as const;
type Op =
  | Readonly<{ op: "say"; i: 0 | 1 | 2 }>
  | Readonly<{ op: "error"; code: (typeof FATAL)[number] | "network" | "no-speech" }>
  | Readonly<{ op: "hangup" | "reconnect" | "tick" | "speech_done" | "start" | "stop" | "close" | "dismiss" }>;
const ops: fc.Arbitrary<Op> = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom<0 | 1 | 2>(0, 1, 2).map((i): Op => ({ op: "say", i })) },
  { weight: 4, arbitrary: fc.constantFrom(...FATAL, "network" as const, "no-speech" as const).map((code): Op => ({ op: "error", code })) },
  ...(["hangup", "reconnect", "tick", "speech_done", "start", "stop", "close", "dismiss"] as const).map((op) => ({
    weight: op === "stop" || op === "close" || op === "dismiss" ? 1 : 2,
    arbitrary: fc.constant<Op>({ op }),
  })),
);
/** Events arrive in separate tasks: let the controller's async work finish between operations. */
const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
};
async function run(history: readonly Op[]): Promise<void> {
  const w = createWire();
  await w.controller.start();
  let n = 0;
  for (const item of history) {
    const card = w.cardOpen();
    const prompt = w.promptOpen();
    if (item.op === "say") w.say(SCAM_LINES[item.i]);
    else if (item.op === "error") w.error(item.code);
    else if (item.op === "hangup") w.room.emit({ type: "hangup_request", id: `r${(n += 1)}` });
    else if (item.op === "reconnect") w.room.emit({ type: "status", status: "open" });
    else if (item.op === "tick") (w.advance(300), w.runtime.tick());
    else if (item.op === "speech_done") w.fx.finish();
    else if (item.op === "start") await w.controller.start();
    else if (item.op === "stop") await w.controller.stop();
    else if (item.op === "close") await w.closeKeen();
    else await w.dismissHangup();
    await flush();
    const closesCard = item.op === "stop" || item.op === "close";
    const closesPrompt = item.op === "stop" || item.op === "dismiss";
    if (card && !closesCard) expect(w.cardOpen(), `the card closed after ${JSON.stringify(item)}`).toBe(true);
    if (prompt && !closesPrompt && !card) expect(w.promptOpen(), `the prompt closed after ${JSON.stringify(item)}`).toBe(true);
  }
}
describe("P34 · the-keen R3, live-station R3.3: station level", () => {
  test.prop([fc.array(ops, { maxLength: 40 })], { numRuns: 300 })(
    "the card and the prompt close only by a completed hold or the user's Stop",
    async (history) => run(history),
  );
  it("regression: the keen card, then audio-capture, keeps the card and the family link", async () => {
    const w = createWire();
    await w.controller.start();
    SCAM_LINES.forEach((line) => w.say(line));
    expect(w.cardOpen()).toBe(true);
    w.error("audio-capture");
    expect(w.cardOpen()).toBe(true);
    expect(w.room.closed()).toBe(false);
    expect(w.recognizerStops()).toBe(1);
    expect(w.controller.getState()).toMatchObject({ phase: "idle", stoppedOpen: true });
    await w.closeKeen();
    expect(w.cardOpen()).toBe(false);
    expect(w.room.closed()).toBe(true);
    expect(w.controller.getState().stoppedOpen).toBe(false);
  });
  it("regression: the hang-up prompt survives not-allowed", async () => {
    const w = createWire();
    await w.controller.start();
    w.room.emit({ type: "hangup_request", id: "r1" });
    expect(w.promptOpen()).toBe(true);
    w.error("not-allowed");
    expect(w.promptOpen()).toBe(true);
    await w.dismissHangup();
    expect(w.promptOpen()).toBe(false);
  });
});
