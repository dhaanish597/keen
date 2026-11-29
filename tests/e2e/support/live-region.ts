// Live regions (R6.1, R6.4): how many polite regions a screen has, and what they say.
import type { Page } from "@playwright/test";
export type LiveRegion = Readonly<{ tag: string; role: string | null; live: string | null; text: string; announcer: boolean }>;
/** Elements that are polite live regions: aria-live="polite", role=status or role=log. */
export async function politeRegions(page: Page): Promise<LiveRegion[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[aria-live="polite"], [role="status"], [role="log"]')].map((el) => ({
      tag: el.tagName.toLowerCase(), role: el.getAttribute("role"), live: el.getAttribute("aria-live"),
      text: (el.textContent ?? "").trim().slice(0, 60), announcer: el.hasAttribute("data-announcer"),
    })),
  );
}
export const describeRegions = (regions: readonly LiveRegion[]): string =>
  regions.map((r) => `<${r.tag}${r.role ? ` role=${r.role}` : ""}${r.live ? ` aria-live=${r.live}` : ""}${r.announcer ? " data-announcer" : ""}>"${r.text}"`).join(", ");
