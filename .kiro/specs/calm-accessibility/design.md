# Design: Calm mode and accessibility

## Overview

The work is mostly shared plumbing that every screen uses, plus checks that make the rules hard to
break: semantic colour tokens per mode, a boot script that sets mode and language before paint,
two settings scopes, a text component that marks fallback English, one announcer per screen, a
pure motion plan, a build step that strips pending strings, subset fonts, generated icons, and an
E2E sweep with axe. Screens owned by other specs adopt these pieces; this spec does not redesign
them.

Names used and not redefined: `SettingsSchema`, `parseSettings`, `applyForWhom`
(`apps/web/src/settings/settings-store.ts`); `t`, `DEFAULT_BUNDLE`, `DEFAULT_PENDING`,
`defaultShowPending` (`apps/web/src/i18n/`); `checkLocales` (`scripts/lib/locales.mjs`);
`KeenCard`, `useHold` (the-keen); `useReducedMotion` (`apps/web/src/hooks/`).

## Architecture

```
index.html ── boot.js (hashed inline) ── reads keen.settings / keen.viewer ─▶ <html data-mode lang>
React root ── ScopeProvider(scope) ── settings store per scope ─▶ I18nProvider(lang) ─▶ <T k=…> (lang on fallback)
                                     └─▶ ModeProvider(mode) ─▶ motionPlan(stage, mode, reduced)
                                     └─▶ Announcer (one polite region) ◀─ announcementsFor(prev, next)
vite build ── pendingStrip plugin ── locales/{hi,ta}.json minus pending ─▶ dist ─▶ check-dist-pending
```

| File | Role |
|---|---|
| `apps/web/src/index.css` | Raw tokens (exist) plus semantic tokens per `[data-mode]`, `@font-face`, focus ring, `day` variant |
| `apps/web/src/theme/pairs.ts` | Table of every foreground/background pair in use, with its required ratio |
| `apps/web/src/theme/contrast.ts` | Pure WCAG relative luminance and ratio |
| `apps/web/src/theme/motion.ts` | Pure `motionPlan` |
| `apps/web/src/theme/ModeProvider.tsx` | Sets `data-mode`, exposes the plan |
| `apps/web/src/settings/viewer-store.ts` | `keen.viewer` scope (lang, calm) for séance, Graveyard, `/lab`, Rehearsal |
| `apps/web/src/settings/ScopeProvider.tsx` | Picks the scope by route |
| `apps/web/src/i18n/resolve.ts` | Pure `resolveText(bundle, pending, lang, key)` → `{ text, lang }` |
| `apps/web/src/i18n/T.tsx` | Renders text, adds `lang` when it differs from the page |
| `apps/web/src/i18n/LanguageSwitch.tsx` | Three options in their own scripts; locked while listening |
| `apps/web/src/a11y/Announcer.tsx`, `a11y/announce.ts` | One polite region; pure `announcementsFor` |
| `apps/web/src/a11y/SkipLink.tsx` | Skip to main |
| `apps/web/index.html` | Hosts the inline boot script (hashed in the CSP, see below) |
| `apps/web/vite/pending-strip.ts` | Vite plugin: drops pending entries from hi and ta JSON in production |
| `scripts/check-dist-pending.mjs`, `scripts/check-tokens.mjs` | Build and source checks |
| `scripts/subset-fonts.mjs`, `scripts/check-fonts.mjs` | Subsetting; P55 coverage and size budget |
| `apps/web/icons/keen.svg`, `scripts/make-icons.mjs` | Icon source and rasteriser |
| `apps/web/public/fonts/<family>/{*.woff2,OFL.txt}`, `public/fonts/SOURCES.md` | Fonts, licences, source URLs and SHA-256 |
| `playwright.config.ts`, `tests/e2e/a11y.spec.ts`, `tests/e2e/support/*.ts` | E2E sweep and helpers |

### Boot script and the CSP
A calm-mode parent must never see a flash of the night palette, so mode and language are set
before first paint. Module scripts run after parsing, so the boot code is a small inline script
(under 600 bytes: read two keys, parse defensively, set two attributes, never throw). Its SHA-256
goes into the `script-src` of `apps/web/public/_headers` (ops-hardening), and `check-csp` fails if
the hash and the script differ.
Rejected: a module script (flash of the wrong palette); an unhashed inline script (breaks the CSP).

### Two settings scopes
`keen.settings` (station, setup, Replay) and `keen.viewer` (séance, Graveyard, `/lab`,
Rehearsal). The judge path opens the demo séance in a second tab of the same browser; with one key,
changing the séance language would change the station mid-Replay through the `storage` event.
Rejected: one shared key; per-route keys (a guardian would set the language three times).

```ts
// settings/viewer-store.ts
export const ViewerSettingsSchema = z.object({ lang: LangSchema, calm: z.boolean() }).strict();
export const VIEWER_KEY = "keen.viewer";
export function parseViewer(raw: string | null): Readonly<{ settings: ViewerSettings; reset: boolean }>;
```

## Components and Interfaces

```ts
// theme/contrast.ts
export function contrastRatio(fg: `#${string}`, bg: `#${string}`): number;   // WCAG 2.2 formula
// theme/pairs.ts
export type PairUse = "text" | "large-text" | "graphic" | "keen-text";
export const PAIR_MIN: Readonly<Record<PairUse, number>> = { text: 4.5, "large-text": 3, graphic: 3, "keen-text": 7 };
export const TOKEN_PAIRS: readonly Readonly<{ mode: "night" | "day" | "keen"; fg: string; bg: string; use: PairUse }>[];

// theme/motion.ts
export type MotionPlan = Readonly<{ ambient: boolean; transitionMs: 0 | 200 | 300 | 400;
  maxAnimated: 0 | 1 | 3; maxFlashHz: 0 | 3 }>;
export function motionPlan(input: Readonly<{ stage: Stage; mode: "night" | "day"; reduced: boolean;
  view: "station" | "guardian" | "other" }>): MotionPlan;
```
`motionPlan` returns `ambient: false, transitionMs: 0, maxAnimated: 0` when `reduced` or mode is
`day`. Otherwise the station gets `maxAnimated: 1` and no ambient layer; guardian and Replay views
get ambient layers from stage 1 (seance-view decides which) with `maxAnimated: 3`, and
`maxFlashHz` is 3 everywhere (lamps breathe at ≤ 0.5 Hz).

```ts
// i18n/resolve.ts
export function resolveText(bundle: Bundle, pending: ReadonlySet<string>, lang: Lang, key: string,
  showPending: boolean): Readonly<{ text: string; lang: Lang }>;
// pending or missing hi/ta → English with lang "en"; missing en → the key itself, lang "en"
// a11y/announce.ts
export type AnnounceState = Readonly<{ stage: Stage; cutIn: string; familyAlerted: boolean;
  familyJoined: number; degraded: boolean; connection: "online" | "offline" | "reconnecting";
  progress: string | null; result: string | null }>;
export function announcementsFor(prev: AnnounceState | null, next: AnnounceState): readonly string[];
// one key per changed field in a fixed order; prev null (first render) → none
```
`Announcer` writes the keys' text into its region in one update, clearing it 1 s later so that
the same text can be announced again on a later change. Screens pass their state; they never write
to the region directly.

```ts
// vite/pending-strip.ts — build only (apply: "build"), skipped when VITE_SHOW_PENDING === "true"
export function stripPending(map: Readonly<Record<string, string>>, lang: Lang,
  pending: ReadonlySet<string>): Readonly<Record<string, string>>;
export function pendingStrip(): Plugin;   // transforms **/locales/{hi,ta}.json
```
`scripts/check-dist-pending.mjs` reads both `pending.json` files and the hi and ta source values,
and fails if any pending value of 4 or more characters occurs in any file under `apps/web/dist`.
It prints the key, never the value.

### Tokens

Semantic tokens map to the raw tokens already in `index.css`. Ratios are computed with the WCAG
formula from the current hex values; P50 recomputes them in a test.

| Semantic | Night | Day | Pair checked | Night ratio | Day ratio |
|---|---|---|---|---|---|
| `--color-surface` / `--color-text` | bakelite / bone | paper / ink | text | 15.73 | 16.56 |
| `--color-raised` / `--color-text` | cabinet / bone | paper / ink | text | 12.70 | 16.56 |
| `--color-muted` on surface | cloak | graphite | text | 8.82 | 8.79 |
| `--color-accent` on surface | lamp | amber-deep | text | 9.77 | 5.87 |
| `--color-danger` on surface | keen | keen-deep | text | 7.67 | 7.43 |
| `--color-safe` on surface | dress | dress-deep | text | 11.21 | 6.05 |
| `--color-focus` on surface | focus-night | focus-day | graphic | 10.77 | 5.92 |
| `--color-lamp-off-line` on surface | new token, ≥ 3:1 (for example brass) | graphite | graphic | 8.12 | 8.79 |
| Keen card text / action | ink on paper; paper on keen-deep | same | keen-text | 16.56; 7.43 | same |

`lamp-off` (#4a3a22) stays as the unlit fill only: on bakelite it is 1.78:1, so an unlit lamp is
drawn with the outline token and the number and label carry the state. `keen-fill` (#b3261e) with
paper text is 6.06:1, below 7:1, so the keen card action uses `keen-deep`.

Tailwind 4 variant: `@custom-variant day (&:where([data-mode=day], [data-mode=day] *));`.
Focus ring: `outline: 3px solid var(--color-focus); outline-offset: 2px` on `:focus-visible`;
`scroll-padding-bottom` equals the help footer height so focus is never hidden (4.3).

### Fonts

| Family | Use | Ranges kept | Files |
|---|---|---|---|
| Atkinson Hyperlegible Next | body, UI | U+0020–007E, U+00A0–00FF, U+2010–2027, U+2030–203A, U+20B9, U+2212 | variable wght |
| Atkinson Hyperlegible Mono | times, IDs | U+0020–007E, U+20B9 | regular |
| IM Fell English SC | wordmark, Latin ceremonial titles | U+0020–007E | regular |
| Tiro Devanagari Hindi | hi headings | U+0900–097F, U+200C–200D, U+25CC, U+20B9 | regular |
| Noto Sans Devanagari | hi body fallback | same as above | regular, bold (or variable) |
| Tiro Tamil | ta headings | U+0B82–0BFA, U+200C–200D, U+25CC, U+20B9 | regular |
| Noto Sans Tamil | ta body fallback | same as above | regular, bold (or variable) |

Subsetting uses `subset-font` (harfbuzz compiled to WebAssembly, so no native addon), pinned to an
exact version at least 24 hours old, with layout features kept (`GSUB`, `GPOS`, `GDEF`). Source
files are downloaded by the owner from the official repositories; `SOURCES.md` records URL,
version and SHA-256, and the script refuses a source whose hash differs. `check-fonts` reads each
output's character map through harfbuzz and checks P55 and the size budget.
Rejected: Google Fonts CDN (a third-party request on every visit, and the CSP would need it);
`pyftsubset` (Python is not in the toolchain); unsubset files (several hundred KB per script).
Latin fonts are precached by the service worker; Devanagari and Tamil fonts use runtime
cache-first, so a Latin user never downloads them.

### Icons

`apps/web/icons/keen.svg`: a round brass jack with one lit amber lamp above it on bakelite, no
text. `make-icons.mjs` opens it in Playwright Chromium, screenshots 192, 512 and 180 px, and a
512 px maskable version with the art inside the 80% safe zone; output goes to
`apps/web/public/icons/` with the SVG copied as `icon.svg`. The manifest in `vite.config.ts` lists
them. Rejected: `sharp` or `resvg` (new native or wasm dependency for four files).

## Data Models

`keen.settings` keeps the existing `SettingsSchema`. `keen.viewer` uses `ViewerSettingsSchema`.
New locale keys: `settings.lang.label`, `settings.lang.locked`, `settings.calm.label`,
`i18n.pending_note`, `a11y.skip`, plus announcement keys owned by each screen's spec.

## Correctness Properties

### Property P50: every token pair in use meets its contrast minimum
*For every* entry in `TOKEN_PAIRS`, and for any mode, `contrastRatio(fg, bg)` is at least
`PAIR_MIN[use]`; and every colour pair that the E2E sweep reads from computed styles on a key route
appears in `TOKEN_PAIRS`.
**Validates: Requirements 3.1, 3.2, 3.3**

### Property P51: the page language and fallback marks are always right
*For any* bundle, pending set, chosen language and key, `resolveText` returns the chosen
language's value when it exists and is not hidden, and otherwise English with `lang: "en"`; and
for any sequence of language choices and reloads in one scope, `<html lang>` equals the last
choice and the other scope's language is unchanged.
**Validates: Requirements 8.2, 8.3, 8.5**

### Property P52: no pending value survives the production strip
*For any* locale map and pending set, `stripPending` keeps exactly the entries that are not pending
for that language, so no pending value remains and every reviewed value is kept unchanged.
**Validates: Requirements 9.1**

### Property P53: one announcement per change
*For any* sequence of `AnnounceState` values, `announcementsFor` returns one key for each field
that changed between consecutive states and none for an unchanged state, and the first state
gives none.
**Validates: Requirements 6.2**

### Property P54: the motion plan obeys mode and reduced motion
*For any* stage, mode, reduced flag and view, `motionPlan` has `ambient: false`, `transitionMs: 0`
and `maxAnimated: 0` when reduced or in day mode; the station never gets `maxAnimated` above 1;
and `maxFlashHz` never exceeds 3.
**Validates: Requirements 7.1, 7.2, 7.3**

### Property P55: subset fonts cover every locale character
*For every* character in every en, hi and ta value of both locale sets, the subset font assigned to
that character's script (Latin, Devanagari, Tamil) has a glyph for it, ignoring whitespace and the
placeholder braces.
**Validates: Requirements 10.3**

## Error Handling

| Case | Behaviour |
|---|---|
| Stored settings unreadable in the boot script | Defaults (night, en); the store resets later as today |
| Font fails to load | System fallback stack per script (Noto first); text stays readable |
| Chosen language has pending strings | English with `lang="en"` and `i18n.pending_note` in Settings |
| `prefers-reduced-motion` changes while open | `useReducedMotion` updates the plan at once |
| Icon or font source hash mismatch | Script stops with the file name; nothing is written |

## Testing Strategy

- **Unit (Vitest + jsdom):** `contrastRatio` against known WCAG values; `resolveText`; viewer
  store parse; `LanguageSwitch` lock while listening; `T` adds `lang` only on fallback; skip link.
- **Property (fast-check, ≥ 100 runs):** P50 over `TOKEN_PAIRS`; P51 with generated bundles,
  pending sets and choice sequences; P52 on `stripPending`; P53 with generated state sequences;
  P54 over all inputs; P55 in `check-fonts` over the real locale files (exhaustive).
- **Build checks:** `check-tokens`, `check-dist-pending`, `check-fonts` in CI after `pnpm build`.
- **E2E (Playwright + axe):** `tests/e2e/a11y.spec.ts` sweeps every key route that exists at two
  viewports and both modes with the WCAG 2.2 tags; helpers measure target boxes, count live regions,
  read `<html lang>`, check `scrollWidth`, emulate `reducedMotion: "reduce"` and assert no running
  animations (`document.getAnimations()`), and tab through the judge path. The station and séance
  specs keep their own E2E files and import the helpers.
- **Device (owner):** Hindi and Tamil text at calm sizes on the Samsung F15, conjuncts and vowel
  signs intact, buttons fit; logged in docs/KIRO_LOG.md.

## Decisions to record (numbers assigned when added to docs/DECISIONS.md)

1. **Hashed inline boot script for mode and language.** Rejected: module script; unhashed inline.
2. **Two settings scopes.** Rejected: one key; per-route keys.
3. **Pending strings stripped at build time.** Rejected: runtime hiding only (values still ship).
4. **Fonts subset with `subset-font`, script fonts loaded by `unicode-range`.** Rejected: CDN;
   `pyftsubset`; full files.
5. **Icons rasterised with Playwright.** Rejected: `sharp`, `resvg`.
6. **44 px targets off the station.** Rejected: 24 px (the WCAG minimum, too small for guardians on
   phones); 56 px everywhere (the séance transcript would need much more scrolling).
7. **Keen action on `keen-deep`, unlit lamps outlined.** Rejected: `keen-fill` (6.06:1); fill-only
   lamps (1.78:1).
