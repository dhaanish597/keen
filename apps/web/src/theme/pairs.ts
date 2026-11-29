// Every foreground/background colour pair that a screen uses, with the contrast it must reach (P50).
// The hex values mirror the raw tokens in index.css; pairs.test.ts reads index.css and fails if a
// value here drifts from it. Add a row here when a screen starts using a new pair.
import type { Hex } from "./contrast.ts";
export type PairUse = "text" | "large-text" | "graphic" | "keen-text";
export const PAIR_MIN: Readonly<Record<PairUse, number>> = { text: 4.5, "large-text": 3, graphic: 3, "keen-text": 7 };
export type PairMode = "night" | "day" | "keen";
export const TOKEN_HEX = {
  bakelite: "#0e0c0a",
  walnut: "#1c1612",
  cabinet: "#2a211b",
  bone: "#efe6d2",
  cloak: "#a9b0ab",
  lamp: "#f2a93b",
  "lamp-off": "#4a3a22",
  brass: "#c9a15a",
  dress: "#7bd88f",
  keen: "#ff7a6b",
  "keen-fill": "#b3261e",
  "focus-night": "#9cc7d9",
  paper: "#faf6ee",
  ink: "#1a1714",
  graphite: "#4a4540",
  mourning: "#000000",
  "keen-deep": "#9e1b14",
  "dress-deep": "#1e6b3a",
  "amber-deep": "#8a5300",
  "focus-day": "#0b57d0",
} as const satisfies Readonly<Record<string, Hex>>;
export type TokenName = keyof typeof TOKEN_HEX;
export type TokenPair = Readonly<{ mode: PairMode; fg: TokenName; bg: TokenName; use: PairUse }>;
const night = (fg: TokenName, bg: TokenName, use: PairUse = "text"): TokenPair => ({ mode: "night", fg, bg, use });
const day = (fg: TokenName, bg: TokenName, use: PairUse = "text"): TokenPair => ({ mode: "day", fg, bg, use });
const keen = (fg: TokenName, bg: TokenName): TokenPair => ({ mode: "keen", fg, bg, use: "keen-text" });
/** Night and day rows are the effective colours: in day mode the night names are remapped (index.css). */
export const TOKEN_PAIRS: readonly TokenPair[] = [
  // Night Exchange: text on the three surfaces.
  night("bone", "bakelite"), night("bone", "walnut"), night("bone", "cabinet"),
  night("cloak", "bakelite"), night("cloak", "walnut"), night("cloak", "cabinet"),
  night("lamp", "bakelite"), night("lamp", "walnut"),
  night("keen", "bakelite"), night("keen", "walnut"),
  night("dress", "bakelite"), night("dress", "walnut"),
  night("brass", "bakelite"), night("brass", "walnut"),
  night("bakelite", "lamp"), night("bakelite", "bone"),
  // Night: graphics that carry state (lamp outline, borders, focus ring, lit lamp).
  night("brass", "bakelite", "graphic"), night("brass", "walnut", "graphic"),
  night("focus-night", "bakelite", "graphic"), night("focus-night", "walnut", "graphic"),
  night("lamp", "bakelite", "graphic"), night("lamp", "walnut", "graphic"),
  night("bone", "bakelite", "graphic"), night("keen", "bakelite", "graphic"),
  // Day Exchange (calm mode): paper and ink.
  day("ink", "paper"), day("graphite", "paper"), day("amber-deep", "paper"),
  day("keen-deep", "paper"), day("dress-deep", "paper"), day("paper", "amber-deep"),
  day("graphite", "paper", "graphic"), day("focus-day", "paper", "graphic"),
  day("amber-deep", "paper", "graphic"), day("ink", "paper", "graphic"),
  day("keen-deep", "paper", "graphic"), day("graphite", "paper", "large-text"),
  // The keen card is the same in both modes and needs 7:1 for all of its text.
  keen("ink", "paper"), keen("paper", "ink"), keen("graphite", "paper"), keen("paper", "keen-deep"),
  keen("keen-deep", "paper"),
];
