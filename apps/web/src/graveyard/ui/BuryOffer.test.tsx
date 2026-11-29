import type { CallSummary } from "@keen/engine";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n/I18nProvider.tsx";
import type { CallEnd } from "../../station/runtime.ts";
import { BuryOffer } from "./BuryOffer.tsx";

const summary: CallSummary = { maxStage: 5, trail: [1, 3, 5], explanation: ["explain.combo.authority_payment"], family: "digital_arrest" };
const end = (over: Partial<CallEnd> = {}): CallEnd => ({ summary, token: "tok-9", lang: "en", ...over });
const created = new Response(JSON.stringify({ ok: true, id: "AbCdEfGhIjKl", status: "pending" }), { status: 201 });

function show(callEnd: CallEnd | null, fetchFn: typeof fetch = (async () => created.clone()) as unknown as typeof fetch) {
  return render(
    <I18nProvider lang="en" showPending>
      <BuryOffer callEnd={callEnd} source="live" fetchFn={fetchFn} />
    </I18nProvider>,
  );
}
afterEach(cleanup);

describe("BuryOffer", () => {
  it("shows nothing when there is nothing to bury", () => {
    expect(show(null).container.textContent).toBe("");
    cleanup();
    expect(show(end({ summary: { ...summary, maxStage: 2, trail: [1, 2] } })).container.textContent).toBe("");
  });

  it("offers Bury this script with the card as it would appear and the one-line promise", () => {
    show(end());
    expect(screen.getByRole("heading", { name: "Bury this script" })).toBeTruthy();
    expect(screen.getByText("Only this card is sent. No words from the call.")).toBeTruthy();
    expect(screen.getByText("Digital arrest", { selector: "h2" })).toBeTruthy();
    expect(screen.getByText("Someone who claimed to be an official asked for money.")).toBeTruthy();
    expect(Number.parseInt(screen.getByRole("button", { name: "Send" }).style.minHeight, 10)).toBeGreaterThanOrEqual(56);
    expect(screen.getByRole("button", { name: "Not now" })).toBeTruthy();
  });

  it("lets the family be changed, and the preview follows", () => {
    show(end());
    const select = screen.getByLabelText("Which kind of script was it?") as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual([
      "digital_arrest", "courier_customs", "bank_kyc", "investment_group", "electricity", "relative_emergency", "tech_support", "job_task", "unknown",
    ]);
    fireEvent.change(select, { target: { value: "bank_kyc" } });
    expect(screen.getByText("Bank KYC", { selector: "h2" })).toBeTruthy();
  });

  it("sends the card, then says 'Sent for review.' and hides the buttons", async () => {
    const fetchFn = vi.fn(async () => created.clone());
    show(end(), fetchFn as unknown as typeof fetch);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send" })));
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Sent for review.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  });

  it("says plainly when it could not be sent and keeps Send available", async () => {
    show(end(), (async () => new Response("{}", { status: 429 })) as unknown as typeof fetch);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Send" })));
    expect(screen.getByText("That could not be sent. You can try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
  });

  it("'Not now' closes the offer", () => {
    const view = show(end());
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(view.container.textContent).toBe("");
  });
});
