// L1 (bugfix-room-wipe-and-split-numbers): a taar names the stage the verdict is really at.
// The station clamps a risk-only taar up to stage 3; the room must not label it "Told to keep it secret".
import { describe, expect, it } from "vitest";
import { renderTaar } from "../../../src/telegram/taar.ts";
import { t } from "../../../src/telegram/strings.ts";
import { Harness, se, sock, tg, verdictOf } from "./helpers.ts";
import { forAll } from "../helpers/prop.ts";
type Stage = 0 | 1 | 2 | 3 | 4 | 5;
function taarStages(verdictStage: Stage | null, alertStage: 3 | 4 | 5): { telegram: number[]; seance: number[] } {
  const h = new Harness();
  h.init([tg(1), se(2)]);
  h.connect(sock("st1", "station"));
  h.connect(sock("g2", "guardian", se(2).gid));
  if (verdictStage !== null) h.send("st1", { type: "verdict", id: "v1", verdict: verdictOf(verdictStage, 55) });
  h.last = [];
  const effects = h.alert(alertStage);
  return {
    telegram: effects.flatMap((e) => (e.kind === "telegram_taar" ? [e.stage] : [])),
    seance: effects.flatMap((e) => (e.kind === "send" && e.message.type === "alert" ? [e.message.stage] : [])),
  };
}
describe("taar label matches the real stage (L1 · R11.1)", () => {
  it("regression: a risk-only taar at verdict stage 1 is a stage 1 taar, not stage 3", () => {
    expect(taarStages(1, 3).telegram).toEqual([1]);
  });
  it("stage 2 keeps its own label", () => {
    expect(taarStages(2, 3).telegram).toEqual([2]);
  });
  it("a stage 3 verdict still sends stage 3; a stage 5 keen is unchanged, even on a risk-only keen", () => {
    expect(taarStages(3, 3).telegram).toEqual([3]);
    expect(taarStages(5, 5).telegram).toEqual([5]);
    expect(taarStages(3, 5).telegram).toEqual([5]);
  });
  it("without a verdict, the alert's own stage is used", () => {
    expect(taarStages(null, 4).telegram).toEqual([4]);
  });
  it("the séance alert keeps the crossing stage (3 to 5): its type cannot carry stage 1 or 2 yet", () => {
    expect(taarStages(1, 3).seance).toEqual([3]);
  });
  it("renders stage 1 and 2 with their plain labels in every language", () => {
    for (const lang of ["en", "hi", "ta"] as const) {
      for (const stage of [1, 2] as const) {
        const taar = renderTaar({ nickname: "Amma", stage, lang, seanceUrl: "https://keen.example/seance/x#t=y", callbackData: "H" });
        expect(taar.text.toLowerCase()).toContain(t(lang, `stage.${stage}.plain`).toLowerCase());
      }
    }
  });
  it("P27b · for any verdict stage and alert stage, the Telegram taar names the verdict's stage while it is 1 or 2, else the alert's", async () => {
    await forAll("P27b", (rng) => ({
      verdict: rng.pick([null, 0, 1, 2, 3, 4, 5] as const), alert: rng.pick([3, 4, 5] as const),
    }), ({ verdict, alert }) => {
      const [shown] = taarStages(verdict, alert).telegram;
      const expected = verdict === 1 || verdict === 2 ? verdict : alert;
      expect(shown).toBe(expected);
    }, { runs: 100 });
  });
});
