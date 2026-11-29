// L1 (bugfix-taar-stage-label): an alert carries the real stage, 0 to 5, and every channel names that stage's one label.
// The earlier room-only patch (bugfix-room-wipe-and-split-numbers T3.1) had the room name the verdict's stage on Telegram while
// the séance alert stayed clamped to 3; its tests asserted that split, so they are replaced here.
import { initialState, step, ENGINE_CONFIG } from "@keen/engine";
import { describe, expect, it } from "vitest";
import { renderTaar } from "../../../src/telegram/taar.ts";
import { t } from "../../../src/telegram/strings.ts";
import { Harness, se, sock, tg, verdictOf } from "./helpers.ts";
import { arrayOf, forAll, shrinkArray } from "../helpers/prop.ts";
type Stage = 0 | 1 | 2 | 3 | 4 | 5;
const STAGES = [0, 1, 2, 3, 4, 5] as const;
const labelKey = (stage: number): string => (stage === 0 ? "taar.label.risk" : `stage.${stage}.plain`);
type Seen = { telegram: number[]; seance: { stage: number; labelKey: string }[] };
function seen(verdictStage: Stage | null, alertStage: Stage): Seen {
  const h = new Harness();
  h.init([tg(1), se(2)]);
  h.connect(sock("st1", "station"));
  h.connect(sock("g2", "guardian", se(2).gid));
  if (verdictStage !== null) h.send("st1", { type: "verdict", id: "v1", verdict: verdictOf(verdictStage, 55) });
  h.last = [];
  const effects = h.alert(alertStage);
  return {
    telegram: effects.flatMap((e) => (e.kind === "telegram_taar" ? [e.stage] : [])),
    seance: effects.flatMap((e) => (e.kind === "send" && e.message.type === "alert" ? [{ stage: e.message.stage, labelKey: e.message.labelKey }] : [])),
  };
}
describe("taar label matches the real stage (L1 · R10, R11)", () => {
  it("regression: a risk-only taar at stage 2 is a stage 2 taar on Telegram and in the séance, not stage 3", () => {
    const out = seen(2, 2);
    expect(out.telegram).toEqual([2]);
    expect(out.seance).toEqual([{ stage: 2, labelKey: "stage.2.plain" }]);
  });
  it("stage 1 keeps its own label, and stage 0 gets the neutral one", () => {
    expect(seen(1, 1).seance).toEqual([{ stage: 1, labelKey: "stage.1.plain" }]);
    expect(seen(0, 0).seance).toEqual([{ stage: 0, labelKey: "taar.label.risk" }]);
    expect(seen(0, 0).telegram).toEqual([0]);
  });
  it("stage 3 to 5 read as before, and a keen is stage 5 whatever the verdict was", () => {
    for (const stage of [3, 4, 5] as const) expect(seen(stage, stage).seance).toEqual([{ stage, labelKey: `stage.${stage}.plain` }]);
    expect(seen(3, 5).telegram).toEqual([5]);
  });
  it("the verdict does not decide: the alert's own stage is used with no verdict at all", () => {
    expect(seen(null, 4).telegram).toEqual([4]);
    expect(seen(null, 1).seance).toEqual([{ stage: 1, labelKey: "stage.1.plain" }]);
  });
  it("rejects a stage outside 0 to 5 as a bad message", () => {
    const h = new Harness();
    h.init([tg(1)]);
    h.connect(sock("st1", "station"));
    const effects = h.send("st1", { type: "alert", id: "a", event: "taar", stage: 6 });
    expect(effects.filter((e) => e.kind === "telegram_taar")).toEqual([]);
  });
  it("renders every stage in every language: stages 1 to 5 with number and label, stage 0 with the neutral label and no number", () => {
    for (const lang of ["en", "hi", "ta"] as const) {
      for (const stage of STAGES) {
        const taar = renderTaar({ nickname: "Amma", stage, lang, seanceUrl: "https://keen.example/seance/x#t=y", callbackData: "H" });
        const text = taar.text.toLowerCase();
        expect(text, `${lang} ${stage}`).toContain(t(lang, labelKey(stage) as never).toLowerCase());
        if (stage === 0) expect(text, `${lang} 0`).not.toMatch(/\b0\b/);
        else expect(text, `${lang} ${stage}`).toContain(String(stage));
      }
    }
  });
});
const TYPES = ["AUTHORITY_CLAIM", "ACCUSATION", "ISOLATION_DEMAND", "URGENCY_THREAT", "VERIFICATION_PRETEXT", "CREDENTIAL_REQUEST",
  "REMOTE_ACCESS", "PAYMENT_DEMAND", "PROMISE_OF_GAIN", "EMOTIONAL_LEVER", "LEGIT_MARKER"] as const;
type SignalType = (typeof TYPES)[number];
function engineAlert(types: readonly SignalType[]): { stage: Stage } | null {
  let state = initialState("S0123456789abcde");
  for (const [i, type] of types.entries()) {
    const window = [{ id: `u${i}`, t: i, text: "hello there" }];
    const candidates = [{ type, confidence: 1, source: "llm" as const, evidence: "hello", utteranceId: `u${i}` }];
    const out = step(state, { now: i + 1, lang: "en", window, candidates }, ENGINE_CONFIG);
    state = out.state;
    const taar = out.events.find((e) => e.type === "taar");
    if (taar !== undefined) return { stage: taar.stage as Stage };
  }
  return null;
}
describe("P61 · R10, R11 the taar's label is the plain label of the stage when it fired", () => {
  it("for any run of the real engine in which the taar fires, the room names that stage on the séance and on Telegram", async () => {
    let lowStages = 0;
    await forAll("P61", (rng) => arrayOf(rng, 1, 8, (r) => r.pick(TYPES)), (types) => {
      const fired = engineAlert(types);
      if (fired === null) return;
      if (fired.stage < 3) lowStages += 1;
      const out = seen(fired.stage, fired.stage);
      expect(out.seance).toEqual([{ stage: fired.stage, labelKey: labelKey(fired.stage) }]);
      expect(out.telegram).toEqual([fired.stage]);
    }, { runs: 300, shrink: (v) => shrinkArray(v).filter((x) => x.length > 0) });
    expect(lowStages, "the generator must reach a taar below stage 3").toBeGreaterThan(0);
  });
});
