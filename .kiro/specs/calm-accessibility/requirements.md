# Requirements: Calm mode and accessibility

## Introduction

This spec makes every Keen screen readable and usable by an older, frightened person on a basic
Android phone, and by anyone using a screen reader, keyboard or switch. It covers calm mode ("Day
Exchange") across the station, séance, Replay, Graveyard and `/lab`; a Night Exchange design pass
on shared tokens; WCAG 2.2 AA; the language switch with persisted choice and `lang` attributes; a
build gate that keeps pending translations out of the demo bundle; self-hosted, subset OFL fonts;
PWA icons; Playwright + axe E2E across the key routes; and an a11y-auditor run.

Screen behaviour that other specs own stays theirs: the station's escalation (live-station), the
séance atmosphere (seance-view), the keen card and hold (the-keen), Replay and Graveyard
(replay-graveyard). This spec supplies shared tokens, components and checks, and verifies their
screens against them. Requirements-First; correctness properties are in `design.md`.

## Glossary

- **Mode**: `night` (Night Exchange) or `day` (calm mode, Day Exchange), set on `<html data-mode>`.
- **Semantic token**: a CSS custom property such as `--color-surface` whose value depends on mode.
- **Key route**: `/`, `/setup`, `/seance/*`, `/replay`, `/graveyard`, `/lab`, and `/rehearsal`
  if it ships.
- **Station scope / viewer scope**: settings in `keen.settings` (station, setup, Replay) or
  `keen.viewer` (séance, Graveyard, `/lab`, Rehearsal).
- **Pending string**: a hi or ta value listed in a `pending.json`, not yet reviewed by the owner.
- **Announcement**: text written to the screen's polite live region.

## Requirements

### Requirement 1: Calm mode across routes

**User Story:** As a parent, I want a plain paper-and-ink screen, so that nothing on it frightens me.

#### Acceptance Criteria

1. EVERY key route SHALL render in the mode of its settings scope, AND THE mode and language SHALL
   be set as `data-mode` and `lang` on `<html>` before first paint by a boot script whose hash is
   in the CSP (ops-hardening), never by an unhashed inline script.
2. WHEN setup answers "a parent", calm mode SHALL be on (live-station 2.2); the viewer scope SHALL
   default to night, AND both scopes SHALL offer a calm mode switch from every key route.
3. WHILE calm mode is on, THE app SHALL show the paper and ink palette, Tiro headings, the lamp
   strip, the mourning border, cords and the toll ticket, AND SHALL show no grain, fog, drone,
   red glow or IM Fell English SC.
4. THE keen card SHALL look the same in both modes.

### Requirement 2: Night Exchange design pass

**User Story:** As the owner, I want every screen built from one token set, so that both modes stay
consistent and checkable.

#### Acceptance Criteria

1. `apps/web/src/index.css` SHALL define semantic tokens (surface, raised surface, text, muted
   text, accent, lamp on, lamp off outline, danger, safe, focus) for both modes.
2. Components SHALL use only semantic tokens or the keen card's fixed tokens, AND
   `pnpm check-tokens` SHALL fail on a hex, `rgb()`, `hsl()` or `oklch()` colour literal in
   `apps/web/src` outside `index.css`.
3. THE type scale SHALL follow ui-design.md (station body 22 px, transcript 20 px, keen headline
   44 px, button labels 28 px bold; calm mode +25%; line height 1.5 Latin, 1.7 Devanagari and Tamil).
4. IM Fell English SC SHALL appear only on the wordmark and Latin ceremonial titles of at least
   28 px, never on body text and never on the keen card.

### Requirement 3: Contrast and no colour-only state

**User Story:** As a user with weak eyesight or colour blindness, I want text that stands out and
state in words, so that I can read it in a dim room and never misread it.

#### Acceptance Criteria

1. EVERY text and background token pair used in either mode SHALL reach 4.5:1, or 3:1 for text of
   at least 24 px or 18.66 px bold (P50).
2. Lamp outlines, focus rings, input borders and other graphics needed to understand state SHALL
   reach 3:1 against their adjacent colour (P50).
3. ALL text on the keen card, including its action, SHALL reach 7:1 (P50).
4. EVERY lamp, badge, border and status SHALL pair its colour with text, AND lamps SHALL also
   differ in shape (lit lamps filled, unlit outlined) with the stage number.
5. THE stage border width (live-station 7.4) SHALL never be the only sign of a stage.

### Requirement 4: Focus

**User Story:** As a keyboard or switch user, I want to see where I am and move in a sensible
order.

#### Acceptance Criteria

1. EVERY interactive element SHALL show a focus indicator at least 3 px thick that reaches 3:1
   against its surroundings, using `:focus-visible`.
2. Focus order SHALL follow reading order, AND no element SHALL have a positive `tabindex`.
3. A focused element SHALL NOT be hidden behind the help footer or any sticky element (WCAG 2.4.11).
4. WHEN a dialog closes, focus SHALL return to the element that was focused before it opened, or
   to the screen's main heading if that element is gone.
5. EVERY key route SHALL start with a skip link to its main content.

### Requirement 5: Target size and pointer alternatives

**User Story:** As someone with shaky hands, I want buttons I can hit, so that I do not press the
wrong one.

#### Acceptance Criteria

1. ON the station and setup, every target SHALL be at least 56 by 56 CSS px, AND the keen card
   action at least 64 px.
2. ON other key routes, every target SHALL be at least 44 by 44 CSS px.
3. EVERY drag SHALL have a tap or keyboard alternative, AND every hold SHALL be operable by
   holding Space or Enter.
4. AT 360 px width, no key route SHALL scroll sideways at 200% text zoom.

### Requirement 6: Live regions and dialogs

**User Story:** As a screen-reader user, I want to hear what changed, once, and alerts that cannot
vanish by accident.

#### Acceptance Criteria

1. EACH key route SHALL have exactly one polite live region, mounted at load and empty at first.
2. A change of stage, cut-in status, family alerted, family joined, degraded badge, connection
   state, Replay progress or Graveyard result SHALL produce exactly one announcement, AND an
   unchanged state SHALL produce none (P53).
3. Announcements SHALL use the same i18n keys as the visible text.
4. Dialogs (the keen card, the hang-up prompt) SHALL announce through their `alertdialog` role,
   not through the polite region.
5. THE keen card and the hang-up prompt SHALL be `alertdialog`s with an accessible name and
   description, focus on their one action and focus kept inside while open.
6. THEY SHALL close only after a 2-second hold (the-keen, P34), AND Escape SHALL NOT close them.
7. THE E2E suite SHALL check both on the station and the keen card on the séance.

### Requirement 7: Reduced motion

**User Story:** As someone who gets dizzy, I want a still screen.

#### Acceptance Criteria

1. WHILE `prefers-reduced-motion: reduce` matches or calm mode is on, THE app SHALL run no
   ambient animation, AND state changes SHALL be instant.
2. OTHERWISE, the station SHALL animate at most one element at a time, for 200 to 400 ms, AND no
   element SHALL flash more than 3 times a second (P54).
3. Motion settings SHALL come from one pure function of stage, mode and the media query (P54).

### Requirement 8: Language switch and `lang`

**User Story:** As a Tamil speaker, I want the whole screen in Tamil and my choice remembered.

#### Acceptance Criteria

1. EVERY key route SHALL offer en, hi and ta, each option named in its own language and script
   with its own `lang` attribute.
2. THE choice SHALL persist in its settings scope, AND `<html lang>` SHALL equal it (P51).
3. WHEN a pending string falls back to English, ITS element SHALL carry `lang="en"` (P51).
4. WHILE the station is listening, THE station's switch SHALL be disabled with the reason
   `settings.lang.locked`, because recognition uses the same language (D33).
5. A change in one scope SHALL NOT change the other, so that a demo séance in a second tab never
   changes the station.

### Requirement 9: Pending-string gate

**User Story:** As the owner, I want no unreviewed Hindi or Tamil in the demo, so that nothing
wrong is shown to a judge or a parent.

#### Acceptance Criteria

1. THE production build SHALL remove every pending value from the bundle, unless
   `VITE_SHOW_PENDING=true` (P52).
2. `pnpm check-dist-pending` SHALL fail IF any pending value appears in `apps/web/dist`, AND CI and
   `pnpm deploy` SHALL run it after the build.
3. `node scripts/check-locales.mjs` (P21) SHALL keep running in CI.
4. Settings SHALL show `i18n.pending_note` WHILE the chosen language has pending strings.

### Requirement 10: Self-hosted fonts

**User Story:** As a user on a slow connection, I want text that appears quickly and renders
Hindi and Tamil correctly, without calling another server.

#### Acceptance Criteria

1. THE app SHALL self-host IM Fell English SC, Tiro Devanagari Hindi, Tiro Tamil, Atkinson
   Hyperlegible Next, Atkinson Hyperlegible Mono, Noto Sans Devanagari and Noto Sans Tamil as
   WOFF2 under `apps/web/public/fonts/`, with each family's `OFL.txt` committed beside it.
2. THE fonts SHALL be subset by `scripts/subset-fonts.mjs` to the Unicode ranges in the design,
   keeping the OpenType layout features needed for conjuncts and vowel signs.
3. EVERY character in every locale value SHALL be covered by the font assigned to its script (P55).
4. `@font-face` rules SHALL use `font-display: swap` and `unicode-range`, so that a Latin-only page
   downloads no Devanagari or Tamil font.
5. THE total WOFF2 size SHALL stay within the budget recorded in docs/DECISIONS.md, AND a check
   SHALL fail above it.
6. THE app SHALL make no request to another origin for fonts.

### Requirement 11: PWA manifest and icons

**User Story:** As a family member, I want to install Keen on my parent's phone like an app.

#### Acceptance Criteria

1. THE manifest SHALL list a 192 px and a 512 px PNG, a 512 px maskable PNG and an SVG icon, AND
   `index.html` SHALL link a 180 px apple-touch icon.
2. THE icons SHALL come from one committed SVG source drawn as a switchboard jack and lamp, and
   SHALL be rasterised by `scripts/make-icons.mjs` with the existing Playwright Chromium.
3. THE icons SHALL contain no deity imagery, agency logo or emblem, skull, bat or pumpkin.
4. Chrome's installability check SHALL pass on the deployed app.

### Requirement 12: E2E with Playwright and axe, and the a11y-auditor run

**User Story:** As the owner, I want accessibility checked on every push and reviewed
independently before submission, so that a later change cannot break it silently.

#### Acceptance Criteria

1. `tests/e2e/a11y.spec.ts` SHALL load every key route that exists at 360 by 740 and 1280 by 800,
   in night and day modes, and run axe with tags `wcag2a`, `wcag2aa`, `wcag21aa` and `wcag22aa`
   with no violations.
2. THE suite SHALL also check target sizes (5.1, 5.2), one live region (6.1), `<html lang>` in en,
   hi and ta (8.2), no sideways scroll (5.4), no animation under reduced motion (7.1), and a
   keyboard-only pass through the judge path.
3. `pnpm test:e2e` SHALL run the suite against the built app served by `wrangler dev`, AND a CI job
   SHALL run it on every push to `main` without any repository secret.
4. THE a11y-auditor agent SHALL run once the key routes exist, AND its report SHALL land in
   `.kiro/reports/a11y-<date>.md` with file and line for every finding.
5. EVERY Critical or High finding SHALL be fixed or recorded as accepted in docs/DECISIONS.md
   before the `kiroween-submission` tag.

## Analysis notes

Pass run on 29 Nov 2026 against the steering files, D28 to D38, the live-station, seance-view,
the-keen and replay-graveyard specs, `apps/web/src/index.css`, the i18n bundle and
`scripts/check-locales.mjs`. Fixed in place:

1. **Unlit lamps fail contrast (3.2, 3.4).** `lamp-off` on `bakelite` is 1.78:1. Unlit lamps get an
   outline token that reaches 3:1, and the stage number and label carry the state.
2. **The keen action on `keen-fill` is 6.06:1 with paper text (3.3).** Below 7:1. The design uses
   `keen-deep` (7.43:1).
3. **Pending strings already ship (9.1).** `bundle.ts` hides them at runtime in production, but
   `import.meta.glob` puts every value in the bundle. "Never ship" needs a build-time strip.
4. **One settings key would let the séance tab change the station (8.5).** The judge path opens
   the demo séance in a second tab of the same browser; a shared key fires a `storage` event.
5. **Switching language mid-call (8.4).** Recognition uses the screen language (D33), so the
   station locks the switch while listening.
6. **Fallback English needs `lang="en"` (8.3)**, or a Hindi screen reader voice reads English badly.
7. **"Every state change" was untestable (6.2)** and now names the states and requires exactly one
   announcement.

Checked and left as is: targets on non-station routes are 44 px, above WCAG 2.2's 24 px, because
guardians use those pages on phones too; Escape does not close the keen card, which WCAG allows
for an alert that needs a deliberate action; the stage-4 hiding and border widths stay in
live-station.

Open questions for the owner:

1. Font budget: is 400 KB of WOFF2 in total acceptable, with only the chosen script's fonts
   downloaded? Task 3.2 measures it.
2. Who reviews Hindi and Tamil before the demo build? Until then those screens show English with
   `lang="en"`.
3. The a11y-auditor prompt still says "The Wail" (old name). Update it to "the keen" in task 6.1?
4. Should Rehearsal be in the E2E sweep if it ships late?
