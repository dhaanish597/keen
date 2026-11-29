import type { FamilyGuess } from "@keen/engine";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Announcer } from "../a11y/Announcer.tsx";
import { I18nProvider } from "../i18n/I18nProvider.tsx";
import { DEFAULT_BUNDLE } from "../i18n/bundle.ts";
import { GhostFileSchema } from "./ghosts.ts";
import RehearsalPage from "./RehearsalPage.tsx";

afterEach(cleanup);
const lines = (tag: string) => [
  { speaker: "caller", text: `${tag} hello` }, { speaker: "user", text: "u" }, { speaker: "caller", text: `${tag} pressure` },
  { speaker: "user", text: "u" }, { speaker: "caller", text: `${tag} money` }, { speaker: "caller", text: `${tag} goodbye` },
];
const ghost = (id: string, family: string, lang: string) => ({
  id, family, lang, script: "latin", turns: lines(id), marks: [{ turn: 0, stage: 1 }, { turn: 2, stage: 4 }, { turn: 4, stage: 5 }],
});
const FILE = GhostFileSchema.parse({
  version: 1, source: "train", defaults: { en: "digital_arrest-en-01" },
  ghosts: [ghost("digital_arrest-en-01", "digital_arrest", "en"), ghost("job_task-en-03", "job_task", "en")],
});
const graveyard = (families: FamilyGuess[]) => ({
  ok: true, nextCursor: null,
  tombstones: families.map((family, i) => ({
    id: `row${String(i).padStart(9, "0")}`, status: "approved", family, maxStage: 5, trail: [1, 5], explanation: ["explain.legit"],
    lang: "en", day: "2026-11-29", source: "live", approvedDay: "2026-11-30",
  })),
});
const okFetch = (families: FamilyGuess[] = []) => vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(graveyard(families)), { status: 200 }));
const asFetch = (fn: unknown) => fn as typeof fetch;
const en = DEFAULT_BUNDLE.en;
const pageFor = (fn: unknown, file = FILE) => <><Announcer /><RehearsalPage fetchFn={asFetch(fn)} file={file} /></>;
const announced = (): string => document.querySelector("[data-announcer]")?.textContent ?? "";
const start = async () => fireEvent.click(await screen.findByRole("button", { name: en["rehearsal.start"] as string }));
const cardNames = () => within(screen.getByRole("group", { name: "What will you do?" })).getAllByRole("button").map((b) => b.textContent);

describe("Rehearsal-lite (replay-graveyard 11)", () => {
  it("says it is a practice call, in every phase", async () => {
    render(pageFor(okFetch()));
    expect(screen.getByText("Practice call. Not real.")).toBeDefined(); // while loading
    await start();
    expect(screen.getByText("Practice call. Not real.")).toBeDefined(); // while deciding
    fireEvent.click(within(screen.getByRole("group", { name: "What will you do?" })).getByRole("button", { name: /Hang up/ }));
    expect(await screen.findByText("Practice finished")).toBeDefined();
    expect(screen.getByText("Practice call. Not real.")).toBeDefined(); // when done
  });
  it("makes one cached list request and nothing else: no session, no model, no taar", async () => {
    const fn = okFetch(["job_task"]);
    render(pageFor(fn));
    await start();
    fireEvent.click(within(screen.getByRole("group", { name: "What will you do?" })).getByRole("button", { name: /Hang up/ }));
    expect(fn.mock.calls.map((c) => [String(c[0]), c[1]?.method ?? "GET"])).toEqual([["/api/graveyard", "GET"]]);
  });
  it("uses the default ghost when the list cannot be fetched, and still works", async () => {
    render(pageFor(vi.fn(async () => { throw new Error("offline"); })));
    await start();
    expect(screen.getByText("digital_arrest-en-01 hello")).toBeDefined();
  });
  it("uses the default ghost when the answer is not the expected shape", async () => {
    render(pageFor(vi.fn(async () => new Response("<html>", { status: 200 }))));
    await start();
    expect(screen.getByText("digital_arrest-en-01 hello")).toBeDefined();
  });
  it("picks the ghost of the family most often buried", async () => {
    render(pageFor(okFetch(["job_task", "job_task", "bank_kyc"])));
    await start();
    expect(screen.getByText("job_task-en-03 hello")).toBeDefined();
  });
  it("offers three cards after a stage-marked caller line: that stage's rite card, a risky reply and Hang up", async () => {
    render(pageFor(okFetch()));
    await start();
    expect(screen.getByRole("group", { name: "What will you do?" })).toBeDefined();
    expect(cardNames().sort()).toEqual(["Hang up", "I will call back on the official number.", "Okay, tell me what you need."]);
    fireEvent.click(screen.getByRole("button", { name: "I will call back on the official number." }));
    expect(cardNames().sort()).toEqual(["Fine, I will do it right now.", "Hang up", "I will not decide anything on this call."]);
  });
  it("uses the callback line as the rite card for stage 5", async () => {
    render(pageFor(okFetch()));
    await start();
    for (let i = 0; i < 2; i += 1) fireEvent.click(within(screen.getByRole("group", { name: "What will you do?" })).getAllByRole("button").find((b) => /call back|decide/.test(b.textContent ?? "")) as HTMLElement);
    expect(cardNames()).toContain("Hang up and call your family on their usual number.");
  });
  it("rotates the order of the cards from one turn to the next", async () => {
    render(pageFor(okFetch()));
    await start();
    const first = cardNames()[0];
    fireEvent.click(screen.getByRole("button", { name: "I will call back on the official number." }));
    expect(cardNames()[0]).not.toBe(first);
  });
  it("answers each choice kindly and never blames", async () => {
    render(pageFor(okFetch()));
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Okay, tell me what you need." }));
    expect(screen.getByText(en["rehearsal.feedback.risky"] as string, { ignore: "[data-announcer]" })).toBeTruthy();
    expect(announced(), "said once by the shared Announcer").toBe(en["rehearsal.feedback.risky"]);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    for (const key of ["rehearsal.feedback.rite", "rehearsal.feedback.risky", "rehearsal.feedback.hang_up", "rehearsal.band.steady", "rehearsal.band.learning", "rehearsal.band.practice"]) {
      expect(en[key], key).not.toMatch(/wrong|fail|stupid|foolish|should have|your fault|mistake|bad/i);
    }
  });
  it("shows the caller's lines as the call goes on, and a score of 100 after all calm choices", async () => {
    render(pageFor(okFetch()));
    await start();
    for (let i = 0; i < 3; i += 1) fireEvent.click(within(screen.getByRole("group", { name: "What will you do?" })).getAllByRole("button").find((b) => /I will |Hang up and/.test(b.textContent ?? "")) as HTMLElement);
    expect(await screen.findByText("Safe choices: 100 out of 100")).toBeDefined();
    expect(screen.getByText(en["rehearsal.band.steady"] as string)).toBeDefined();
    expect(screen.getByText("digital_arrest-en-01 goodbye")).toBeDefined();
  });
  it("scores risky choices lower and shows the matching band", async () => {
    render(pageFor(okFetch()));
    await start();
    for (let i = 0; i < 3; i += 1) fireEvent.click(within(screen.getByRole("group", { name: "What will you do?" })).getAllByRole("button").find((b) => /Okay|Fine|did nothing/.test(b.textContent ?? "")) as HTMLElement);
    expect(await screen.findByText("Safe choices: 0 out of 100")).toBeDefined();
    expect(screen.getByText(en["rehearsal.band.practice"] as string)).toBeDefined();
  });
  it("Hang up ends it at once, with the result and official help in reach", async () => {
    render(pageFor(okFetch()));
    await start();
    fireEvent.click(within(screen.getByRole("group", { name: "What will you do?" })).getByRole("button", { name: /Hang up/ }));
    expect(await screen.findByText("Practice finished")).toBeDefined();
    expect(screen.getByText("Safe choices: 100 out of 100")).toBeDefined();
    expect(screen.queryByRole("group", { name: "What will you do?" })).toBeNull();
    expect(screen.getByRole("link", { name: /1930/ })).toBeDefined();
  });
  it("Practise again starts over with the same ghost", async () => {
    render(pageFor(okFetch()));
    await start();
    fireEvent.click(within(screen.getByRole("group", { name: "What will you do?" })).getByRole("button", { name: /Hang up/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Practise again" }));
    expect(screen.getByRole("group", { name: "What will you do?" })).toBeDefined();
    expect(screen.getAllByText(/digital_arrest-en-01 hello/)).toHaveLength(1);
  });
  it("every button is at least 56 px high", async () => {
    render(pageFor(okFetch()));
    await start();
    for (const button of screen.getAllByRole("button")) expect(Number.parseInt(button.style.minHeight, 10)).toBeGreaterThanOrEqual(56);
  });
  it("in Hindi it says the practice call is in English for now, and marks the caller's lines as English", async () => {
    render(<I18nProvider lang="hi" showPending>{pageFor(okFetch())}</I18nProvider>);
    await waitFor(() => expect(screen.getByRole("button", { name: "अभ्यास कॉल शुरू कीजिए" })).toBeDefined());
    expect(screen.getByText("फ़िलहाल यह अभ्यास कॉल अंग्रेज़ी में है।")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "अभ्यास कॉल शुरू कीजिए" }));
    expect(screen.getByText("digital_arrest-en-01 hello").closest("[lang]")?.getAttribute("lang")).toBe("en");
    expect(screen.getByText("अभ्यास कॉल। असली नहीं।")).toBeDefined();
  });
  it("says so calmly when there is no ghost at all", async () => {
    render(pageFor(okFetch(), { ...FILE, ghosts: [], defaults: {} }));
    expect(await screen.findByText("There is no practice call ready on this device.")).toBeDefined();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
