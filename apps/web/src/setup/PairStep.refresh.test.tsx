// The pair step shows a family member who pairs while the code is on screen, and says so once
// (bugfix-android-device, bug 3).
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Announcer } from "../a11y/Announcer.tsx";
import { AppProviders } from "../AppProviders.tsx";
import { createSettingsStore } from "../settings/settings-store.ts";
import { GUARDIAN_POLL_MS } from "./guardian-poll.ts";
import { PairStep } from "./PairStep.tsx";
import { STATION_KEY } from "./stations-client.ts";

const memory = (): Storage => {
  const data = new Map<string, string>();
  return { get length() { return data.size; }, clear: () => data.clear(), getItem: (k) => data.get(k) ?? null, key: (i) => [...data.keys()][i] ?? null, removeItem: (k) => void data.delete(k), setItem: (k, v) => void data.set(k, v) };
};
const STATION = { stationId: "s".repeat(16), credential: "cred-1", nickname: "Amma", lang: "en" };
const people: { gid: string; channel: "telegram" | "seance"; createdAt: number }[] = [];
const fetchFn = (async (url: string) => {
  if (url.endsWith("/pairing-codes")) {
    return new Response(JSON.stringify({ ok: true, code: "c1", pairUrl: "https://keen.test/pair#c=c1", telegramUrl: "https://t.me/KeenOperatorBot?start=c1", expiresAt: Date.now() + 600_000 }));
  }
  return new Response(JSON.stringify({ ok: true, stationId: STATION.stationId, nickname: "Amma", lang: "en", guardians: people }));
}) as typeof fetch;
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const announcer = (): string => document.querySelector("[data-announcer]")?.textContent ?? "";

beforeEach(() => {
  vi.useFakeTimers();
  people.length = 0;
  const storage = memory();
  storage.setItem(STATION_KEY, JSON.stringify(STATION));
  render(<AppProviders store={createSettingsStore(memory())}><Announcer /><PairStep fetchFn={fetchFn} storage={storage} onNext={vi.fn()} onSkip={vi.fn()} /></AppProviders>);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("PairStep while the code is on screen", () => {
  it("replaces 'Nobody has paired yet.' with the family member, and announces it once", async () => {
    await settle();
    expect(screen.getByText("Nobody has paired yet.")).toBeDefined();
    expect(announcer()).not.toContain("A family member has paired.");
    people.push({ gid: "aaaaaaaaaaaa", channel: "telegram", createdAt: Date.UTC(2026, 11, 2) });
    await settle(GUARDIAN_POLL_MS);
    expect(screen.queryByText("Nobody has paired yet.")).toBeNull();
    expect(screen.getByRole("list", { name: "Family paired" })).toBeDefined();
    expect(announcer()).toBe("A family member has paired.");
    await settle(1_500);
    expect(announcer()).toBe("");
    await settle(GUARDIAN_POLL_MS);
    expect(announcer()).toBe("");
  });
});
