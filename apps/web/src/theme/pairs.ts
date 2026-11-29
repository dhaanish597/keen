// Every foreground/background colour pair that a screen uses, with the contrast it must reach (P50).
// The hex values mirror the raw tokens in index.css (Enamel Exchange, ui-design.md); pairs.prop.test.ts
// reads index.css and fails if a value here drifts from it. Add a row here when a screen starts using a
// new pair. Never lower PAIR_MIN to make a row pass.
import type { Hex } from "./contrast.ts";
export type PairUse = "text" | "large-text" | "graphic" | "keen-text";
export const PAIR_MIN: Readonly<Record<PairUse, number>> = { text: 4.5, "large-text": 3, graphic: 3, "keen-text": 7 };
/** Both data-mode values are bright now, so a pair is either on the page (cream, plates) or on the keen card. */
export type PairMode = "page" | "keen";
export const TOKEN_HEX = {
  cream: "#fff8e7",
  plate: "#ffffff",
  ink: "#14213d",
  muted: "#3d3d3d",
  exchange: "#0b3d91",
  signal: "#ffc72c",
  teal: "#00627a",
  amber: "#8a5a00",
  rust: "#a8321a",
  danger: "#b3141e",
  safe: "#0a6b4a",
  line: "#c9b98f",
  paper: "#faf6ee",
  mourning: "#000000",
} as const satisfies Readonly<Record<string, Hex>>;
export type TokenName = keyof typeof TOKEN_HEX;
/**
 * Names from the Night Exchange palette that index.css remaps to a bright token, so screens that
 * still say bg-bakelite or text-bone turn bright without being rewritten. Each value must exist in TOKEN_HEX.
 */
export const LEGACY_ALIAS = {
  bakelite: "cream",
  walnut: "plate",
  cabinet: "line",
  bone: "ink",
  cloak: "muted",
  lamp: "signal",
  "lamp-off": "line",
  brass: "ink",
  dress: "safe",
  keen: "danger",
  "keen-fill": "danger",
  "focus-night": "exchange",
  graphite: "muted",
  "dress-deep": "safe",
  "amber-deep": "amber",
  "focus-day": "exchange",
} as const satisfies Readonly<Record<string, TokenName>>;
export type TokenPair = Readonly<{ mode: PairMode; fg: TokenName; bg: TokenName; use: PairUse }>;
const page = (fg: TokenName, bg: TokenName, use: PairUse = "text"): TokenPair => ({ mode: "page", fg, bg, use });
const keen = (fg: TokenName, bg: TokenName): TokenPair => ({ mode: "keen", fg, bg, use: "keen-text" });
const INKS = ["ink", "muted", "exchange", "teal", "amber", "rust", "danger", "safe"] as const;
const FLATS = ["exchange", "teal", "amber", "rust", "danger", "safe", "ink"] as const;
const onPage = INKS.flatMap((fg) => [page(fg, "cream"), page(fg, "plate")]);
const onFlat = FLATS.flatMap((bg) => [page("plate", bg), page("cream", bg)]);
/** Text pairs are the effective colours: legacy names resolve through LEGACY_ALIAS before they are checked. */
export const TOKEN_PAIRS: readonly TokenPair[] = [
  // Text in each ink on the page (cream) and on a plate (white).
  ...onPage,
  // White and cream text on a flat enamel plate: stage plates, primary buttons, Hang up now.
  ...onFlat,
  // Ink on the signal lamp fill, and ink or muted on a pressed or hovered plate (line).
  page("ink", "signal"), page("ink", "line"), page("muted", "line"),
  // Text on the keen card's paper ground when it is not the card (tombstones, tickets).
  page("ink", "paper"), page("muted", "paper"), page("paper", "amber"), page("paper", "ink"),
  // Large text only: nothing uses a lighter colour for it, but the rule is that it needs 3:1.
  page("ink", "cream", "large-text"), page("plate", "exchange", "large-text"), page("plate", "danger", "large-text"),
  // Graphics that carry state: rims, lamps, borders, the focus ring and its halo.
  page("ink", "cream", "graphic"), page("ink", "plate", "graphic"), page("ink", "signal", "graphic"),
  page("exchange", "cream", "graphic"), page("exchange", "plate", "graphic"), page("signal", "ink", "graphic"),
  page("teal", "cream", "graphic"), page("amber", "cream", "graphic"), page("rust", "cream", "graphic"),
  page("danger", "cream", "graphic"), page("safe", "cream", "graphic"), page("muted", "cream", "graphic"),
  page("ink", "line", "graphic"),
  // The keen card is the same in both modes and needs 7:1 for all of its text.
  keen("ink", "paper"), keen("muted", "paper"), keen("paper", "ink"), keen("plate", "ink"), keen("ink", "plate"),
  keen("mourning", "paper"),
];
