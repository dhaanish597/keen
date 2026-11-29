import type { CallSummary } from "@keen/engine";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CallEnd } from "../station/runtime.ts";
import { BURY_WINDOW_MS, useBury } from "./useBury.ts";

const summary: CallSummary = { maxStage: 5, trail: [1, 3, 5], explanation: ["explain.combo.authority_payment"], family: "digital_arrest" };
const end = (over: Partial<CallEnd> = {}): CallEnd => ({ summary, token: "tok-9", lang: "en", ...over });
const created = { ok: true, id: "AbCdEfGhIjKl", status: "pending" };
const NOW = Date.UTC(2026, 10, 29, 6, 0);

function setup(callEnd: CallEnd | null, reply: () => Response = () => new Response(JSON.stringify(created), { status: 201 })) {
  const fetchFn = vi.fn(async () => reply());
  const hook = renderHook((props: { end: CallEnd | null }) => useBury({ callEnd: props.end, source: "live", fetchFn: fetchFn as unknown as typeof fetch, now: () => Date.now() }), { initialProps: { end: callEnd } });
  return { hook, fetchFn };
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useBury", () => {
  it("offers a tombstone built from keys when the call reached stage 3 or more", () => {
    const { hook } = setup(end());
    expect(hook.result.current.tombstone).toEqual({ family: "digital_arrest", maxStage: 5, trail: [1, 3, 5], explanation: ["explain.combo.authority_payment"], lang: "en", day: "2026-11-29", source: "live" });
  });

  it("offers nothing below stage 3, without a summary, or without a token", () => {
    expect(setup(end({ summary: { ...summary, maxStage: 2, trail: [1, 2] } })).hook.result.current.tombstone).toBeNull();
    expect(setup(end({ summary: null })).hook.result.current.tombstone).toBeNull();
    expect(setup(end({ token: null })).hook.result.current.tombstone).toBeNull();
    expect(setup(null).hook.result.current.tombstone).toBeNull();
  });

  it("lets the family be changed and sends exactly the tombstone that was previewed", async () => {
    const { hook, fetchFn } = setup(end());
    act(() => hook.result.current.setFamily("bank_kyc"));
    const previewed = hook.result.current.tombstone;
    expect(previewed?.family).toBe("bank_kyc");
    await act(async () => hook.result.current.send());
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/graveyard");
    expect(JSON.parse(init.body as string)).toEqual(previewed);
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok-9");
    expect(hook.result.current.status).toBe("sent");
  });

  it("goes sending, then sent, and sends only once", async () => {
    const { hook, fetchFn } = setup(end());
    expect(hook.result.current.status).toBe("idle");
    await act(async () => { void hook.result.current.send(); });
    await act(async () => hook.result.current.send());
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(hook.result.current.status).toBe("sent");
  });

  it("says failed on a refusal or an offline request, and allows another try", async () => {
    let status = 429;
    const { hook, fetchFn } = setup(end(), () => (status === 201 ? new Response(JSON.stringify(created), { status }) : new Response("{}", { status })));
    await act(async () => hook.result.current.send());
    expect(hook.result.current.status).toBe("failed");
    status = 201;
    await act(async () => hook.result.current.send());
    expect(hook.result.current.status).toBe("sent");
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("drops the summary after 10 minutes", () => {
    const { hook } = setup(end());
    act(() => void vi.advanceTimersByTime(BURY_WINDOW_MS - 1));
    expect(hook.result.current.tombstone).not.toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    expect(hook.result.current.tombstone).toBeNull();
  });

  it("'Not now' drops it at once, and a new call replaces an old offer", () => {
    const { hook } = setup(end());
    act(() => hook.result.current.dismiss());
    expect(hook.result.current.tombstone).toBeNull();
    hook.rerender({ end: end({ summary: { ...summary, family: "bank_kyc" } }) });
    expect(hook.result.current.tombstone?.family).toBe("bank_kyc");
    hook.rerender({ end: null });
    expect(hook.result.current.tombstone).toBeNull();
  });

  it("never puts a string from the summary other than its keys into the request", async () => {
    const { hook, fetchFn } = setup(end());
    await act(async () => hook.result.current.send());
    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(Object.keys(JSON.parse(init.body as string)).toSorted()).toEqual(["day", "explanation", "family", "lang", "maxStage", "source", "trail"]);
  });
});
