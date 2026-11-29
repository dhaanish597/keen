// The key routes of the sweep (calm-accessibility glossary): what each one needs before it can be read,
// and how big its targets must be (R5.1: 56 px on the station and setup, R5.2: 44 px elsewhere).
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { createDemo } from "./seance";
import { answerAnalyzeLexiconOnly } from "./server";
export type KeyRoute = Readonly<{
  name: string;
  scope: "station" | "viewer";
  minTarget: 44 | 56;
  /** Opens the route (after the scopes are seeded) and waits until its heading is on the screen. */
  open: (page: Page, request: APIRequestContext) => Promise<void>;
}>;
const simple = (path: string): KeyRoute["open"] => async (page) => {
  await answerAnalyzeLexiconOnly(page);
  await page.goto(path);
  await expect(page.locator("main h1, h1").first()).toBeVisible();
};
export const KEY_ROUTES: readonly KeyRoute[] = [
  { name: "station", scope: "station", minTarget: 56, open: async (page) => {
    await answerAnalyzeLexiconOnly(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: /Start listening|listening/i }).first()).toBeVisible();
  } },
  { name: "setup", scope: "station", minTarget: 56, open: simple("/setup") },
  // A set-up station: `seedScopes` stores the station credential and nickname, so Settings lists its family and shows every control.
  { name: "settings", scope: "station", minTarget: 56, open: simple("/settings") },
  { name: "replay", scope: "station", minTarget: 44, open: simple("/replay") },
  { name: "graveyard", scope: "viewer", minTarget: 44, open: simple("/graveyard") },
  { name: "lab", scope: "viewer", minTarget: 44, open: simple("/lab") },
  { name: "rehearsal", scope: "viewer", minTarget: 44, open: simple("/rehearsal") },
  // The guardian's first screen, usually opened on a phone from a link or a QR code (no code in the address: the standby form).
  { name: "pair", scope: "viewer", minTarget: 44, open: simple("/pair") },
  { name: "seance", scope: "viewer", minTarget: 44, open: async (page, request) => {
    const demo = await createDemo(request);
    await page.goto(`${demo.path}${demo.hash}`);
    await expect(page.locator("main h1, h1").first()).toBeVisible();
  } },
];
