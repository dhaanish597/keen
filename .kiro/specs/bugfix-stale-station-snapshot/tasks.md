# Tasks: bugfix-stale-station-snapshot

- [x] 1. Test first (red): reducer tests and properties for a foreign session after a restore (P30, P33), Replay's own
  storage key. Record the real failure in `docs/KIRO_LOG.md`.
- [x] 2. Fix: `restored` marker and id check in `station-state.ts` and `station-step.ts`; `keepSnapshot: false` for Replay in
  `useStationRuntime.ts` and `useReplay.ts`; adjust the P29/P30/P33 simulations for a foreign session.
- [ ] 3. Verify: web typecheck and tests, check-size, check-boundaries, e2e.
