import type { Signal, Verdict } from "@keen/engine";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import { MAX_TRACES, type AnalyzeTrace, type EngineTrace, type StepTrace } from "../trace.ts";
import { EnginePanel } from "./EnginePanel.tsx";

const signal: Signal = { type: "AUTHORITY_CLAIM", confidence: 0.9, source: "lexicon", evidence: "this is the cyber crime branch", utteranceId: "u1" };
const verdict: Verdict = { stage: 1, risk: 20, cutIn: false, keen: false, explanation: ["explain.signal.authority_claim"], signals: [signal] };
const step = (over: Partial<StepTrace> = {}): StepTrace => ({ kind: "step", at: 1, ids: ["u1"], source: "local", accepted: verdict.signals, verdict, ...over });
const analyze = (over: Partial<AnalyzeTrace> = {}): AnalyzeTrace => ({
  kind: "analyze", at: 2, ids: ["u1"], result: "ok", provider: "groq", model: "gpt-oss-20b", latencyMs: 412, degraded: false, ...over,
});
const show = (traces: readonly EngineTrace[]) => render(<I18nProvider lang="en" showPending><EnginePanel traces={traces} /></I18nProvider>);
const panel = () => screen.getByTestId("engine-panel") as HTMLDetailsElement;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("EnginePanel", () => {
  it("shows an empty note before anything has happened", () => {
    show([]);
    expect(panel().textContent).toContain("Nothing yet");
  });

  it("lists, per line, the signals with type, source, confidence and evidence, and the verdict", () => {
    show([step()]);
    const text = panel().textContent ?? "";
    expect(text).toContain("Line 1: stage 1, risk 20");
    expect(text).toContain("AUTHORITY_CLAIM, from the word list, confidence 0.90");
    expect(text).toContain("Heard: “this is the cyber crime branch”");
    expect(text).toContain("The caller claimed to be an official.");
    expect(text).toContain("on this device");
  });

  it("says when a step found no signals, and when a model answer was added", () => {
    show([step({ accepted: [], verdict: { ...verdict, signals: [], stage: 0, risk: 0, explanation: ["explain.none"] } }), step({ source: "candidates" })]);
    expect(panel().textContent).toContain("No signals yet.");
    expect(panel().textContent).toContain("with the model's answer");
  });

  it("shows a model call with its provider, model, latency and outcome", () => {
    show([analyze()]);
    expect(panel().textContent).toContain("Model call: Groq, gpt-oss-20b, 412 ms, answered");
  });

  it("shows a lexicon-only answer as degraded and never as a model answer", () => {
    show([analyze({ result: "degraded", provider: "lexicon", model: "lexicon", latencyMs: 3, degraded: true })]);
    const row = panel().querySelector('[data-trace="analyze"]');
    expect(row?.getAttribute("data-degraded")).toBe("true");
    expect(row?.textContent).toContain("Word list only");
    expect(row?.textContent).not.toMatch(/Model call|Groq|Workers AI|ms/);
  });

  it("shows a failed or limited model call plainly, with no provider", () => {
    show([analyze({ result: "failed", provider: null, model: null, latencyMs: null, degraded: null }), analyze({ result: "rate_limited", provider: null, model: null, latencyMs: null, degraded: null })]);
    expect(panel().textContent).toContain("Model call: no answer");
    expect(panel().textContent).toContain("Model call: too many requests, waiting");
  });

  it("keeps at most 60 rows", () => {
    show(Array.from({ length: MAX_TRACES + 25 }, (_, i) => step({ ids: [`u${i + 1}`] })));
    expect(panel().querySelectorAll("[data-trace]")).toHaveLength(MAX_TRACES);
    expect(panel().textContent).toContain(`Line ${MAX_TRACES + 25}:`);
    expect(panel().textContent).not.toContain("Line 1:");
  });

  it("keeps the line-by-line details closed on a phone and on a desktop: the chips carry the picture", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query }));
    show([]);
    expect(panel().open).toBe(false);
    cleanup();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query }));
    show([]);
    expect(panel().open).toBe(false);
  });
  it("counts accepted signals per step as chips, each utterance's signal once", () => {
    const other: Signal = { ...signal, type: "PAYMENT_DEMAND", utteranceId: "u2", evidence: "send money" };
    show([step({ accepted: [signal] }), step({ accepted: [signal, other] })]);
    const chip = (n: number) => screen.getByTestId("engine-chips").querySelector(`[data-chip="${n}"]`);
    expect(chip(1)?.getAttribute("data-count")).toBe("1");
    expect(chip(5)?.getAttribute("data-count")).toBe("1");
    expect(chip(3)?.getAttribute("data-count")).toBe("0");
    expect(chip(5)?.textContent).toContain("Asking for money or codes");
  });
  it("shows the last model call on a small plate, and word list only when degraded", () => {
    show([analyze({ at: 1 }), analyze({ at: 2, latencyMs: 90 })]);
    expect(screen.getByTestId("engine-last-call").textContent).toBe("Groq · 90 ms");
    cleanup();
    show([analyze({ result: "degraded", provider: "lexicon", model: "lexicon", latencyMs: 3, degraded: true })]);
    expect(screen.getByTestId("engine-last-call").textContent).toBe("word list only");
  });
});
