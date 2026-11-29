import { describe, expect, it } from "vitest";
import { LOCALES, PENDING_REVIEW, REQUIRED_KEYS } from "../../src/switchboard/locales.ts";
const placeholders = (text: string): readonly string[] => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? "").sort();
describe("shared locales (P21 · R11.2, R11.3)", () => {
  it("en, hi and ta have exactly the same key set", () => {
    const en = Object.keys(LOCALES.en).sort();
    expect(Object.keys(LOCALES.hi).sort()).toEqual(en);
    expect(Object.keys(LOCALES.ta).sort()).toEqual(en);
  });
  it("English holds every required key, with a non-empty string", () => {
    for (const key of REQUIRED_KEYS) expect(LOCALES.en[key as keyof typeof LOCALES.en]?.length).toBeGreaterThan(0);
  });
  it("requires stage labels 1 to 5, the taar keys and the api.error keys", () => {
    for (const n of [1, 2, 3, 4, 5]) expect(REQUIRED_KEYS).toContain(`stage.${n}.plain`);
    for (const k of ["text", "keen", "join", "hangup", "paired", "used", "expired", "full", "help", "unpaired", "hangup_sent", "station_offline"]) {
      expect(REQUIRED_KEYS).toContain(`taar.telegram.${k}`);
    }
    expect(REQUIRED_KEYS.some((key) => key.startsWith("api.error."))).toBe(true);
  });
  it("uses the same placeholders in every language", () => {
    for (const key of Object.keys(LOCALES.en) as (keyof typeof LOCALES.en)[]) {
      expect(placeholders(LOCALES.hi[key]), `hi ${key}`).toEqual(placeholders(LOCALES.en[key]));
      expect(placeholders(LOCALES.ta[key]), `ta ${key}`).toEqual(placeholders(LOCALES.en[key]));
    }
  });
  it("marks every model-drafted Hindi and Tamil string as pending review", () => {
    const keys = Object.keys(LOCALES.en).sort();
    expect([...PENDING_REVIEW.hi].sort()).toEqual(keys);
    expect([...PENDING_REVIEW.ta].sort()).toEqual(keys);
  });
  it("keeps calm tone: no exclamation marks and no certainty words in English", () => {
    for (const value of Object.values(LOCALES.en)) {
      expect(value).not.toMatch(/!/);
      expect(value.toLowerCase()).not.toMatch(/this is a scam|definitely/);
    }
  });
  it("taar templates carry the nickname, stage and label placeholders only", () => {
    expect(placeholders(LOCALES.en["taar.telegram.text"])).toEqual(["label", "nickname", "stage"]);
    expect(placeholders(LOCALES.en["taar.telegram.keen"])).toEqual(["label", "nickname", "stage"]);
  });
  it("a risk-only taar (stage 0) has a neutral label and texts with no stage number (bugfix-taar-stage-label L1)", () => {
    expect(REQUIRED_KEYS).toContain("taar.label.risk");
    expect(LOCALES.en["taar.label.risk"]).toBe("Signs of a scam call");
    expect(placeholders(LOCALES.en["taar.label.risk"])).toEqual([]);
    expect(placeholders(LOCALES.en["taar.telegram.risk"])).toEqual(["label", "nickname"]);
    expect(placeholders(LOCALES.en["seance.taar.risk"])).toEqual(["label", "nickname"]);
  });
});
