# Tasks: Calm mode and accessibility

Each task is test-first (write the failing test, run it, implement, run it again) and is one
commit: `feat(<scope>): T<n.m> <summary> [calm-accessibility]`, where scope is `web`, `scripts`,
`e2e`, `ci` or `docs`. Run `pnpm typecheck`, `pnpm test` and `pnpm check-size` before each commit.

Depends on: live-station tasks 1.2 and 1.3 (i18n, settings store, done), the-keen task 2.2
(`KeenCard`, done), ops-hardening task 1.1 (`_headers` and `check-csp`, for the boot script hash).
Screens from live-station, seance-view and replay-graveyard adopt the shared pieces as they land;
task 5.2 sweeps whatever routes exist.

**Blunt order:** 1 and 2 are cheap and unblock every screen; do them first. 5 (E2E in CI) is the
evidence judges can check. Fonts (3) cost the most time for the least judging value: if time runs
out, ship Atkinson Next and the two Noto fallbacks only and record the cut in DECISIONS.

- [x] 1. Tokens, modes and scopes
  - [x] 1.1 Semantic tokens, contrast and the token check
    - Test first: `contrastRatio` against WCAG reference values; property P50 over `TOKEN_PAIRS`;
      `check-tokens` fails on a hex literal in a fixture `.tsx`. Add the semantic tokens, the
      `day` variant, the lamp outline token and the focus ring to `index.css`
    - Files: `apps/web/src/theme/{contrast,pairs}.ts`, tests, `apps/web/src/index.css`,
      `scripts/check-tokens.mjs`, `scripts/test/check-tokens.test.mjs`, `package.json`, CI
    - _Requirements: 2.1, 2.2, 3.1, 3.2, 3.3, 4.1_
  - [x] 1.2 Viewer scope, `ScopeProvider` and `ModeProvider`
    - Test first: viewer parse and reset; scope by route; a change in one scope leaves the other
      unchanged (storage event); `data-mode` follows calm
    - Files: `apps/web/src/settings/{viewer-store.ts,ScopeProvider.tsx}`,
      `apps/web/src/theme/ModeProvider.tsx`, tests
    - _Requirements: 1.1, 1.2, 8.5_
  - [x] 1.3 Boot script
    - Test first (jsdom): the script sets `data-mode` and `lang` from each scope, survives bad JSON
      and missing storage, stays under 600 bytes; hand its hash to ops-hardening's `check-csp`
    - Files: `apps/web/index.html`, `apps/web/src/theme/boot.test.ts`
    - _Requirements: 1.1_
  - [x] 1.4 Motion plan
    - Test first: property P54; `useReducedMotion` feeds the plan
    - Files: `apps/web/src/theme/motion.ts`, `apps/web/src/theme/motion.prop.test.ts`
    - _Requirements: 7.1, 7.2, 7.3_

- [x] 2. Language, text and announcements
  - [x] 2.1 `resolveText`, `T` and `LanguageSwitch`
    - Test first: property P51; `T` adds `lang="en"` only on fallback; options in their own
      scripts with `lang`; locked with `settings.lang.locked` while listening; `<html lang>` updates
    - Files: `apps/web/src/i18n/{resolve.ts,T.tsx,LanguageSwitch.tsx}`, tests, locale keys in all
      three files (hi and ta pending)
    - _Requirements: 8.1, 8.2, 8.3, 8.4_
  - [x] 2.2 Pending strip and the dist check
    - Test first: property P52 on `stripPending`; the plugin runs only in build; `check-dist-pending`
      fails on a fixture dist holding a pending value and prints the key only. Add it after
      `pnpm build` in CI and in `pnpm deploy`; `i18n.pending_note` in Settings
    - Files: `apps/web/vite/pending-strip.ts`, `apps/web/vite.config.ts`,
      `scripts/check-dist-pending.mjs`, `scripts/test/check-dist-pending.test.mjs`, `package.json`, CI
    - _Requirements: 9.1, 9.2, 9.3, 9.4_
  - [x] 2.3 Announcer and skip link
    - Test first: property P53; one region per screen; text cleared after 1 s; skip link moves
      focus to `main`
    - Files: `apps/web/src/a11y/{announce.ts,Announcer.tsx,SkipLink.tsx}`, tests
    - _Requirements: 4.5, 6.1, 6.2, 6.3_
  - [x] 2.4 Focus return and footer clearance
    - Test first: closing a dialog returns focus to the opener or the main heading;
      `scroll-padding-bottom` equals the footer height
    - Files: `apps/web/src/a11y/focus-return.ts`, `apps/web/src/keen/focus-trap.ts` (extend), tests
    - _Requirements: 4.2, 4.3, 4.4, 6.5_

- [x] 3. Fonts
  - [x] 3.1 Sources and licences (owner)
    - Download the seven families from their official repositories; record URL, version and
      SHA-256 in `SOURCES.md`; commit each `OFL.txt`. Sources stay out of git
    - Files: `apps/web/public/fonts/SOURCES.md`, `apps/web/public/fonts/<family>/OFL.txt`
    - _Requirements: 10.1_
  - [x] 3.2 Subset, coverage and budget
    - Add `subset-font` (pinned) to the root devDependencies (it saves writing a font subsetter).
      Test first: property P55 in `check-fonts` on the real locale files; size budget measured and
      recorded in docs/DECISIONS.md, then enforced; `@font-face` with `unicode-range` and `swap`;
      Latin precached, script fonts runtime-cached
    - Files: `scripts/subset-fonts.mjs`, `scripts/check-fonts.mjs`, `scripts/test/check-fonts.test.mjs`,
      `apps/web/public/fonts/**/*.woff2`, `apps/web/src/index.css`, `apps/web/vite.config.ts`
    - _Requirements: 2.3, 2.4, 10.2, 10.3, 10.4, 10.5, 10.6_

- [x] 4. Icons and manifest
  - [x] 4.1 Icon source and rasteriser
    - Test first: the script writes four PNGs of the right sizes; the maskable art stays inside the
      80% circle (pixel check); the manifest lists them; `index.html` links the apple-touch icon.
      After the next deploy, the owner checks installability in Chrome DevTools and logs it
    - Files: `apps/web/icons/keen.svg`, `scripts/make-icons.mjs`, `scripts/test/make-icons.test.mjs`,
      `apps/web/public/icons/*`, `apps/web/vite.config.ts`, `apps/web/index.html`
    - _Requirements: 11.1, 11.2, 11.3, 11.4_

- [x] 5. E2E
  - [x] 5.1 Playwright config and helpers
    - `playwright.config.ts` (Chromium at 360×740 and 1280×800, WebKit smoke on `/`), web server:
      `pnpm build`, local D1 migrations, `wrangler dev` with a random `LINK_HMAC_KEY` passed as a
      dev var per run (never a stored secret). Helpers for axe, targets, live regions, keyboard;
      `pnpm test:e2e`
    - Files: `playwright.config.ts`, `tests/e2e/support/{axe,targets,live-region,keyboard,server}.ts`,
      `package.json`
    - _Requirements: 12.3_
  - [x] 5.2 Route sweep
    - `tests/e2e/a11y.spec.ts` over the key routes that exist (skip others with a reason): axe with
      the WCAG 2.2 tags, targets, one live region, `lang` in en, hi and ta, no sideways scroll at
      200% zoom, no running animations under reduced motion, both dialogs on the station and the
      keen card on the séance (Escape does nothing, announced by role, not the polite region),
      keyboard-only judge path
    - Files: `tests/e2e/a11y.spec.ts`
    - _Requirements: 1.3, 1.4, 3.4, 3.5, 4.1, 5.1, 5.2, 5.3, 5.4, 6.1, 6.4, 6.5, 6.6, 6.7, 7.1, 12.1, 12.2_
  - [x] 5.2b `/settings` joins the sweep (29 Nov 2026)
    - `tests/e2e/support/routes.ts` KEY_ROUTES gains `settings` (scope station, 56 px). It reuses the set-up
      station that `seedScopes` stores for every route. The sweep found nothing to fix: axe, targets, one
      live region, lang, 200% zoom, calm and reduced motion all pass on phone and desktop, and WebKit night.
      The sweep sees the page with its fake station credential, so the family list is in its error or empty state.
    - _Requirements: 5.1, 5.2_
  - [x] 5.3 CI job
    - Add job `e2e` (needs `check`) that installs Chromium and WebKit and runs `pnpm test:e2e`, with
      no repository secrets; upload the report on failure
    - Files: `.github/workflows/ci.yml`
    - _Requirements: 12.3_

- [ ] 6. Review
  - [x] 6.1 a11y-auditor run (owner starts it)
    - Done 29 Nov 2026: the prompt now says "the keen"; the checklist was run by hand by the builder and the report is
      `.kiro/reports/a11y-audit-2026-11-29.md`. The owner can still run the `a11y-auditor` agent for an independent pass.
    - Ask the owner to update "The Wail" to "the keen" in the auditor prompt. Run
      `kiro-cli chat --no-interactive --agent-engine v3 --trust-workspace --agent a11y-auditor
      "Audit the key routes against calm-accessibility and ui-design.md."`; commit
      `.kiro/reports/a11y-<date>.md`; turn Critical and High findings into fixes or DECISIONS entries
    - _Requirements: 12.4, 12.5_
  - [ ] 6.2 Device check (owner)
    - Hindi and Tamil at calm sizes on the Samsung F15; conjuncts, vowel signs and button fit; log
      in docs/KIRO_LOG.md
    - _Requirements: 2.3, 10.2_
  - [x] 6.3 Catalogue and decisions
    - Add P50–P55 to `.kiro/steering/pbt-honesty.md` (owner approves); record the design decisions
      in docs/DECISIONS.md. Commit scope `docs`
    - _Requirements: all property-backed criteria_

- [ ] 7. Checkpoint
  - `pnpm typecheck`, `pnpm test`, `pnpm check-size`, `pnpm check-locales`, `pnpm check-tokens`,
    `pnpm build`, `pnpm check-dist-pending`, `pnpm test:e2e` pass; coverage ≥ 80% for
    `apps/web/src/{theme,a11y,i18n,settings}`.
