// P50, second half: every text/background colour pair a route actually shows is in TOKEN_PAIRS and
// reaches its contrast minimum. Reads computed styles, so it sees what the person sees.
import type { Page } from "@playwright/test";
import { contrastRatio, type Hex } from "../../../apps/web/src/theme/contrast.ts";
import { PAIR_MIN, TOKEN_PAIRS } from "../../../apps/web/src/theme/pairs.ts";
import { TOKEN_HEX } from "../../../apps/web/src/theme/pairs.ts";
export type ShownPair = Readonly<{ fg: Hex; bg: Hex; large: boolean; sample: string }>;
/** Unique text colour and effective background colour pairs of the visible text, as #rrggbb. */
export async function shownPairs(page: Page): Promise<ShownPair[]> {
  return page.evaluate(() => {
    const parse = (value: string): [number, number, number, number] | null => {
      const m = /rgba?\(([^)]+)\)/.exec(value);
      if (m === null) return null;
      const parts = (m[1] ?? "").split(/[ ,/]+/).filter(Boolean).map(Number);
      return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
    };
    const hex = (c: readonly number[]): string => `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
    const backdrop = (el: Element): [number, number, number] | null => {
      for (let node: Element | null = el; node !== null; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.backgroundImage !== "none") return null; // gradients and images: axe covers these
        const c = parse(style.backgroundColor);
        if (c !== null && c[3] > 0) return [c[0], c[1], c[2]];
      }
      return [255, 255, 255];
    };
    const seen = new Map<string, { fg: string; bg: string; large: boolean; sample: string }>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const text = (node.textContent ?? "").trim();
      const el = node.parentElement;
      if (text === "" || el === null || el.closest(".sr-only, [hidden], [inert]")) continue;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none" || el.getBoundingClientRect().width === 0) continue;
      const bg = backdrop(el);
      const fg = parse(style.color);
      if (bg === null || fg === null) continue;
      const mixed = [0, 1, 2].map((i) => (fg[i] ?? 0) * fg[3] + (bg[i] ?? 0) * (1 - fg[3]));
      const size = parseFloat(style.fontSize);
      const bold = Number(style.fontWeight) >= 700;
      const large = size >= 24 || (bold && size >= 18.66);
      const id = `${hex(mixed)}/${hex(bg)}/${large}`;
      if (!seen.has(id)) seen.set(id, { fg: hex(mixed), bg: hex(bg), large, sample: text.slice(0, 24) });
    }
    return [...seen.values()];
  }) as Promise<ShownPair[]>;
}
const KNOWN = new Map<string, number>();
for (const pair of TOKEN_PAIRS) {
  const key = `${TOKEN_HEX[pair.fg]}/${TOKEN_HEX[pair.bg]}`;
  KNOWN.set(key, Math.max(KNOWN.get(key) ?? 0, PAIR_MIN[pair.use]));
}
/** Pairs that are not in the table, or that are below their minimum (4.5, or 3 for large text; 7 on the keen card). */
export function pairProblems(pairs: readonly ShownPair[]): string[] {
  const problems: string[] = [];
  for (const p of pairs) {
    const ratio = contrastRatio(p.fg, p.bg);
    const need = p.large ? PAIR_MIN["large-text"] : PAIR_MIN.text;
    if (ratio < need) problems.push(`${p.fg} on ${p.bg} is ${ratio.toFixed(2)}:1, needs ${need} ("${p.sample}")`);
    else if (!KNOWN.has(`${p.fg}/${p.bg}`)) problems.push(`${p.fg} on ${p.bg} is not in TOKEN_PAIRS ("${p.sample}")`);
  }
  return problems;
}
