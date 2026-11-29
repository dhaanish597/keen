# Tasks: bugfix-station-room-sync

- [x] 1. Test first (red): runtime tests for resend after `notified` and across repeated reconnects (M1); `ended`
  clears the session, shows the badge, reopens quietly while listening (M2). Record real failures in `docs/KIRO_LOG.md`.
- [x] 2. Fix: resend bookkeeping in `runtime.ts`; handle `ended` in `room-sync.ts` and `runtime.ts`; reopen from the
  controller when the station is still listening.
- [x] 3. Lows: bury offer wording (L2). Already done by others when this lane reached them: the unused cut-in code (L4) and the
  bury offer's status on the shared Announcer (commit 9acb643); the station test now pins the Announcer.
- [x] 4. Verify: web typecheck and tests, check-size, check-boundaries, build, all Playwright specs.
