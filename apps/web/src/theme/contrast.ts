// WCAG 2.2 contrast (success criteria 1.4.3, 1.4.6 and 1.4.11). Pure: no DOM, no I/O.
export type Hex = `#${string}`;
const HEX6 = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
/** Reads `#rrggbb`. Anything else is a programming error in a token table, so it throws. */
export function parseHex(hex: string): readonly [number, number, number] {
  const match = HEX6.exec(hex);
  if (match === null) throw new Error(`Not a #rrggbb colour: ${hex}`);
  return [parseInt(match[1] ?? "0", 16), parseInt(match[2] ?? "0", 16), parseInt(match[3] ?? "0", 16)];
}
function linear(channel: number): number {
  const value = channel / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}
/** Relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(hex: Hex): number {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}
/** The WCAG contrast ratio of two colours, 1 to 21, whichever is lighter. */
export function contrastRatio(fg: Hex, bg: Hex): number {
  const a = relativeLuminance(fg);
  const b = relativeLuminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
