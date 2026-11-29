# Tasks: bugfix-taar-stage-label
- [ ] 1. Test first (red): P62 regression property (engine run, station alert, room effects, séance banner), schema tests for
  stage 0..5 and label pairing, Telegram stage 0 text, séance reducer and banner tests. Record the real failures in
  `docs/KIRO_LOG.md`.
- [ ] 2. Fix: `AlertStageSchema` 0..5, `alertLabelKey`, locale keys (`taar.label.risk`, `seance.taar.risk`, `taar.telegram.risk`;
  hi and ta drafts pending), station sends the real stage, room drops `asStage` and `shownStage`, -1 sentinel for "no alert yet",
  séance state and banner. Update R10, R11 and seance R6.3 wording.
- [ ] 3. Verify: typecheck and tests in all packages, check-size, check-boundaries, check-locales, check-csp, build, Playwright.
