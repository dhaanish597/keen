// axe with the WCAG 2.2 tags (R12.1): the same rule set for every route and mode.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
export const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] as const;
/** One line for each violation: rule id, impact and the first targets. Empty when the page is clean. */
export async function axeIssues(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withTags([...WCAG_TAGS]).analyze();
  return result.violations.map((v) => `${v.id} (${v.impact ?? "n/a"}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
}
/** Rules outside the WCAG tags that a screen reader user depends on: a skip link that works, landmarks and one heading. */
export async function axeStructureIssues(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page }).withRules(["skip-link", "region", "landmark-one-main", "page-has-heading-one", "landmark-unique"]).analyze();
  return result.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
}
