// The keen end to end (the-keen T7.1, R1 to R3, R7). Three groups:
//   1. the station's mourning card at stage 5, with a fake recogniser and a mocked service;
//   2. the same stage on the real local Worker, with the séance card in a second tab;
//   3. `checkStoreContract` against the browser's real IndexedDB.
// No model is called: /api/analyze is answered by the test with a lexicon-only reply.
// Run: pnpm exec playwright test tests/e2e/keen
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { contrastRatio, parseRgb } from "./support/contrast";
import { holdButton, listenOnDemoRoom, openGuardianTab } from "./support/guardian";
import { CALLER, mockService, prepareDevice, say, type StationOptions } from "./support/station";
import { ensureWorker, stopWorker } from "./support/worker";
const PAYMENT = "Please transfer the money to this safe account right now.";
const HOLD = /Hold: I hung up/;
async function axeIssues(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}
const card = (page: Page) => page.getByRole("alertdialog");
const action = (page: Page) => card(page).getByRole("button", { name: HOLD });
/** The station at stage 5 on a mocked service: the card is open. */
async function openKeenCard(page: Page, options: StationOptions = {}): Promise<void> {
  await prepareDevice(page, options);
  await mockService(page, options);
  await page.goto("/");
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page.getByRole("button", { name: "Stop listening" })).toBeVisible();
  for (const line of [...CALLER, PAYMENT]) await say(page, line);
  await expect(card(page)).toBeVisible();
  await page.waitForTimeout(450); // the card cross-fades in over 300 ms; checks must see its final colours
}
/** Freezes the page clock a moment ahead, so a hold of 1.9 s or 2.1 s is exact and not a race. */
async function freezeClock(page: Page): Promise<void> {
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1_000));
}
async function pointerHold(page: Page, ms: number): Promise<void> {
  const box = await action(page).boundingBox();
  if (box === null) throw new Error("the card's action is not on the screen");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.clock.runFor(ms);
  await page.mouse.up();
}
test.describe("the station's mourning card at stage 5", () => {
  test("is an alertdialog with three lines and one action that has focus, in paper and a 16 px black border", async ({ page }) => {
    await openKeenCard(page);
    const dialog = card(page);
    await expect(dialog).toHaveAccessibleName("This sounds like a scam.");
    await expect(dialog).toHaveAccessibleDescription("Hang up and call your family on their usual number. Real officials will let you call back tomorrow.");
    await expect(dialog.getByRole("heading", { level: 2, name: "This sounds like a scam." })).toHaveCSS("font-size", "44px");
    await expect(dialog.getByText("Hang up and call your family on their usual number.")).toBeVisible();
    await expect(dialog.getByText("Real officials will let you call back tomorrow.")).toBeVisible();
    await expect(action(page)).toBeFocused();
    expect((await action(page).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(64);
    await expect(dialog).toHaveCSS("background-color", "rgb(250, 246, 238)");
    for (const side of ["top", "right", "bottom", "left"]) {
      await expect(dialog).toHaveCSS(`border-${side}-width`, "16px");
      await expect(dialog).toHaveCSS(`border-${side}-color`, "rgb(0, 0, 0)");
    }
    await expect(page.getByRole("heading", { level: 2 })).toHaveCount(1);
    await expect(page.getByRole("button")).toHaveCount(1); // the one action; "Stop listening" is hidden
  });
  test("hides every other panel and keeps official help in reach", async ({ page }) => {
    await openKeenCard(page);
    await expect(page.getByTestId("meter-live")).toHaveCount(0);
    await expect(page.getByLabel("Heard on the call")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Change settings" })).toHaveCount(0);
    await expect(card(page).getByRole("link", { name: /1930/ })).toHaveAttribute("href", "tel:1930");
    await expect(card(page).getByText(/call your bank on the number printed on your card/i)).toBeVisible();
  });
  for (const calm of [false, true]) {
    test(`${calm ? "calm" : "night"} mode: axe is clean and every line reaches 7:1`, async ({ page }) => {
      await openKeenCard(page, { calm });
      expect(await axeIssues(page), "keen card").toEqual([]);
      const pairs = await card(page).evaluate((root) => {
        const background = (el: Element): string => {
          for (let node: Element | null = el; node; node = node.parentElement) {
            const colour = getComputedStyle(node).backgroundColor;
            if (colour !== "rgba(0, 0, 0, 0)" && colour !== "transparent") return colour;
          }
          return "rgb(255, 255, 255)";
        };
        const withText = (el: Element): boolean => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "");
        return [root, ...root.querySelectorAll("*")].filter(withText).map((el) => ({ text: (el.textContent ?? "").trim().slice(0, 40), fg: getComputedStyle(el).color, bg: background(el) }));
      });
      expect(pairs.length).toBeGreaterThanOrEqual(5);
      for (const pair of pairs) expect(contrastRatio(parseRgb(pair.fg), parseRgb(pair.bg)), pair.text).toBeGreaterThanOrEqual(7);
    });
  }
  test("looks the same in calm and night mode", async ({ browser }) => {
    const seen: string[] = [];
    for (const calm of [false, true]) {
      const context = await browser.newContext({ viewport: { width: 360, height: 780 } });
      const page = await context.newPage();
      await openKeenCard(page, { calm });
      const look = await card(page).evaluate((el) => {
        const s = getComputedStyle(el);
        const head = getComputedStyle(el.querySelector("h2") as Element);
        return JSON.stringify([s.backgroundColor, s.borderTopWidth, s.borderTopColor, head.color, head.fontSize, head.fontFamily]);
      });
      seen.push(look);
      await context.close();
    }
    expect(seen[1]).toBe(seen[0]);
  });
  test("never closes by itself, on Escape, on a tap outside the action, on a new verdict or after minutes", async ({ page }) => {
    await openKeenCard(page);
    await freezeClock(page);
    await page.keyboard.press("Escape");
    await page.mouse.click(30, 300);
    await say(page, "You must act within one hour or your account will be blocked.");
    await page.clock.runFor(10 * 60_000);
    await expect(card(page)).toBeVisible();
    await expect(action(page)).toBeVisible();
  });
  test("a hold of 1.9 s leaves it open and resets; a hold of 2.1 s closes it", async ({ page }) => {
    await openKeenCard(page);
    await freezeClock(page);
    await pointerHold(page, 1_900);
    await expect(card(page)).toBeVisible();
    await expect(page.getByTestId("keen-hold-fill")).toHaveAttribute("style", /width: 0%/);
    await page.keyboard.press("Tab"); // the card keeps focus inside itself, on the action or the help links
    expect(await card(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await action(page).focus();
    await page.keyboard.down("Enter");
    await page.clock.runFor(1_900);
    await page.keyboard.up("Enter");
    await expect(card(page)).toBeVisible();
    await pointerHold(page, 2_100);
    await expect(card(page)).toHaveCount(0);
  });
  test("while held, progress and the hint show as text, with no live region in the dialog (R6.4)", async ({ page }) => {
    await openKeenCard(page);
    await freezeClock(page);
    const box = await action(page).boundingBox();
    await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2);
    await page.mouse.down();
    await page.clock.runFor(1_000);
    await expect(action(page)).toContainText("50%");
    await expect(card(page).getByText("Keep holding")).toBeVisible();
    await expect(card(page).locator('[aria-live], [role="status"], [role="log"]')).toHaveCount(0);
    await page.mouse.up();
  });
  test("after it closes the station keeps the stage-5 label, and the keen does not return in the same call", async ({ page }) => {
    await openKeenCard(page);
    await freezeClock(page);
    await pointerHold(page, 2_100);
    await expect(card(page)).toHaveCount(0);
    await expect(page.getByTestId("meter-live")).toContainText("Step 5 of 5: Asking for money or codes");
    await expect(page.locator(".station-frame")).toHaveCSS("border-top-width", "16px");
    await say(page, "Send the money now or the police will arrest you.");
    await page.clock.runFor(5_000);
    await expect(card(page)).toHaveCount(0);
  });
  test("a reload reopens a card that was not closed, and does not reopen one that was", async ({ page }) => {
    await openKeenCard(page);
    await page.reload();
    await expect(card(page)).toBeVisible();
    await freezeClock(page);
    await pointerHold(page, 2_100);
    await expect(card(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("button", { name: "Start listening" })).toBeVisible();
    await expect(card(page)).toHaveCount(0);
  });
  test("a hang-up request while the card is open changes its headline and is the only card", async ({ page }) => {
    await prepareDevice(page, {});
    const service = await mockService(page, {});
    await page.goto("/");
    await page.getByRole("button", { name: "Start listening" }).click();
    await service.ready();
    for (const line of [...CALLER, PAYMENT]) await say(page, line);
    await expect(card(page)).toBeVisible();
    await service.push({ type: "hangup_request", id: "r1" });
    await expect(card(page).getByRole("heading", { level: 2, name: "Please hang up now." })).toBeVisible();
    await expect(card(page)).toHaveCount(1);
    await expect.poll(() => service.sent().filter((m) => m.type === "ack").map((m) => m.ref)).toEqual(["r1"]);
    await page.waitForTimeout(450);
    expect(await axeIssues(page), "keen card with the hang-up headline").toEqual([]);
  });
  test("works on a 360 px phone without sideways scroll", async ({ page }) => {
    await openKeenCard(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
test.describe("the keen on the real Worker: station, and the séance card in a second tab", () => {
  test.beforeAll(async () => { await ensureWorker(); });
  test.afterAll(() => { stopWorker(); });
  test("stage 5 opens both cards once; Hang up now changes the station's card; the séance card is axe clean and closes only by hold", async ({ page, context }) => {
    const station = await listenOnDemoRoom(page);
    const { page: guardian } = await openGuardianTab(context, await station.guardianUrl());
    await expect(guardian.getByRole("heading", { level: 1, name: "Demo's call" })).toBeVisible();
    for (const line of [...CALLER, PAYMENT]) await say(page, line);
    await expect(card(page)).toBeVisible();
    const sceance = guardian.getByRole("alertdialog");
    await expect(sceance).toBeVisible();
    await expect(sceance.getByRole("heading", { name: "Demo's call sounds like a scam." })).toBeVisible();
    await expect(sceance.getByRole("button", { name: "Hang up now" })).toBeFocused();
    await expect(sceance.getByText("Tap to turn on sound")).toBeVisible(); // no tap yet, so the browser keeps audio locked (R7.5)
    await guardian.waitForTimeout(450);
    expect(await axeIssues(guardian), "séance keen card").toEqual([]);
    await guardian.keyboard.press("Escape"); // a key press unlocks audio and does not close the card
    await expect(sceance.getByText("The keen")).toBeVisible();
    await expect(sceance).toBeVisible();

    await sceance.getByRole("button", { name: "Hang up now" }).click();
    await expect(card(page).getByRole("heading", { level: 2, name: "Please hang up now." })).toBeVisible();
    await expect(sceance.locator("p", { hasText: "Keen showed Demo your message." })).toBeVisible();

    await holdButton(guardian, /Hold to close if this is a false alarm/, 1_000);
    await expect(sceance).toBeVisible(); // a short hold does not close it
    await holdButton(guardian, /Hold to close if this is a false alarm/, 2_500);
    await expect(sceance).toHaveCount(0);
    await expect(card(page)).toBeVisible(); // closing one card does not close the other
  });
});
test.describe("the private store against real IndexedDB (the-keen 4.2)", () => {
  test("checkStoreContract finds nothing broken, and a clip survives a reload", async ({ page }) => {
    await page.goto("/pair");
    const problems = await page.evaluate(async () => {
      const load = new Function("path", "return import(path)") as (path: string) => Promise<Record<string, unknown>>;
      const { openPrivateStore } = (await load("/src/private/store.ts")) as { openPrivateStore: (idb: IDBFactory) => Promise<unknown> };
      const { checkStoreContract } = (await load("/src/private/store-contract.ts")) as { checkStoreContract: (store: unknown) => Promise<string[]> };
      return checkStoreContract(await openPrivateStore(indexedDB));
    });
    expect(problems).toEqual([]);
    const written = await page.evaluate(async () => {
      const load = new Function("path", "return import(path)") as (path: string) => Promise<Record<string, unknown>>;
      const { openPrivateStore } = (await load("/src/private/store.ts")) as { openPrivateStore: (idb: IDBFactory) => Promise<{ putVoice: (id: string, clip: Blob, meta: { durationMs: number }) => Promise<void> }> };
      await (await openPrivateStore(indexedDB)).putVoice("family.keen", new Blob(["fake clip bytes"], { type: "audio/webm" }), { durationMs: 3_000 });
      return true;
    });
    expect(written).toBe(true);
    await page.reload();
    const text = await page.evaluate(async () => {
      const load = new Function("path", "return import(path)") as (path: string) => Promise<Record<string, unknown>>;
      const { openPrivateStore } = (await load("/src/private/store.ts")) as { openPrivateStore: (idb: IDBFactory) => Promise<{ getVoice: (id: string) => Promise<Blob | null>; deleteVoice: (id: string) => Promise<void> }> };
      const store = await openPrivateStore(indexedDB);
      const clip = await store.getVoice("family.keen");
      const body = clip === null ? null : await clip.text();
      await store.deleteVoice("family.keen");
      return body;
    });
    expect(text).toBe("fake clip bytes");
  });
  test("the clip and the secret word are in IndexedDB only, never in localStorage or sessionStorage", async ({ page }) => {
    await page.goto("/pair");
    await page.evaluate(async () => {
      const load = new Function("path", "return import(path)") as (path: string) => Promise<Record<string, unknown>>;
      const { openPrivateStore } = (await load("/src/private/store.ts")) as { openPrivateStore: (idb: IDBFactory) => Promise<{ putVoice: (id: string, clip: Blob) => Promise<void>; putSecret: (v: { has: boolean; word: string | null }) => Promise<void> }> };
      const store = await openPrivateStore(indexedDB);
      await store.putVoice("family.keen", new Blob(["clip"], { type: "audio/webm" }));
      await store.putSecret({ has: true, word: "neelam" });
    });
    const stored = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }));
    expect(stored).not.toMatch(/neelam|clip|family\.keen/);
  });
});
