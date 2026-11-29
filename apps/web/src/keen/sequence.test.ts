import { describe, expect, it } from "vitest";
import { checkSound, STATION_CUE_LIMITS } from "../audio/envelope.ts";
import { KEEN_MAX_MS, planKeenSequence, runKeenSequence, type KeenStep, type PlanInput } from "./sequence.ts";
const base: PlanInput = { sound: "full", hasFamilyVoice: true, hasSecretWord: true, lang: "en", manifest: { en: [], hi: [], ta: [] }, voices: [], canVibrate: true };
const kinds = (steps: readonly KeenStep[]) => steps.map((s) => (s.kind === "line" ? `line:${s.item.key}` : s.kind));
describe("planKeenSequence", () => {
  it("vibrates, plays the low cue, the family voice, the secret-word rite and the ward", () => {
    expect(kinds(planKeenSequence(base))).toEqual(["vibrate", "cue", "line:family.keen", "line:keen.card.rite.secret", "line:keen.card.ward"]);
  });
  it("uses the operator fallback line when no family voice is stored, and the callback rite without a word", () => {
    expect(kinds(planKeenSequence({ ...base, hasFamilyVoice: false, hasSecretWord: false, canVibrate: false }))).toEqual([
      "cue", "line:keen.voice.fallback", "line:keen.card.rite.callback", "line:keen.card.ward",
    ]);
  });
  it("plays no cue and no vibration when Sound is Off, but still speaks", () => {
    expect(kinds(planKeenSequence({ ...base, sound: "off" }))).toEqual(["line:family.keen", "line:keen.card.rite.secret", "line:keen.card.ward"]);
  });
  it("marks the family clip as family and picks operator, voice or text for the rest", () => {
    const steps = planKeenSequence({ ...base, manifest: { en: ["keen.card.ward"], hi: [], ta: [] } });
    const items = steps.flatMap((s) => (s.kind === "line" ? [s.item] : []));
    expect(items.map((i) => i.source)).toEqual(["family", "text", "operator"]);
  });
  it("keeps the cue inside the station limits and the plan inside 30 s", () => {
    const cue = planKeenSequence(base).find((s) => s.kind === "cue");
    expect(cue?.kind === "cue" ? checkSound(cue.spec, STATION_CUE_LIMITS) : ["no cue"]).toEqual([]);
    expect(KEEN_MAX_MS).toBe(30_000);
  });
});
describe("runKeenSequence", () => {
  const steps = planKeenSequence(base);
  it("runs the steps in order and stops lines at the 30 s limit", async () => {
    const log: string[] = [];
    let clock = 0;
    await runKeenSequence(steps, {
      now: () => clock,
      vibrate: (ms) => log.push(`vibrate:${ms}`),
      playCue: async () => void log.push("cue"),
      playLine: async (item) => {
        log.push(item.key);
        clock += 20_000;
        return "done";
      },
    });
    expect(log).toEqual(["vibrate:400", "cue", "family.keen", "keen.card.rite.secret"]);
  });
  it("carries on after a line fails", async () => {
    const log: string[] = [];
    await runKeenSequence(steps, {
      now: () => 0, vibrate: () => undefined, playCue: async () => undefined,
      playLine: async (item) => (log.push(item.key), "failed"),
    });
    expect(log).toEqual(["family.keen", "keen.card.rite.secret", "keen.card.ward"]);
  });
});
