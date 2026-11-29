export type FontScript = "latin" | "devanagari" | "tamil";
export type FontSpec = Readonly<{
  id: string; family: string; dir: string; file: string; upstream: string; licence: string; version: string;
  sha256: string; licenceSha256: string; use: string; script: FontScript | null; unicodeRange: string; weight: string;
  pin: readonly string[] | null;
}>;
export const SOURCE_REPO: string;
export const SOURCE_COMMIT: string;
export const RAW_BASE: string;
export const TOOLS: Readonly<{ fonttools: string; brotli: string }>;
export const FONT_BUDGET_BYTES: number;
export const SOURCE_DIR: string;
export const OUTPUT_DIR: string;
export const FONTS: readonly FontSpec[];
export function parseRanges(text: string): readonly (readonly [number, number])[];
export function inRanges(ranges: readonly (readonly [number, number])[], codePoint: number): boolean;
export function scriptOf(codePoint: number): FontScript;
export function sourceUrl(path: string): string;
