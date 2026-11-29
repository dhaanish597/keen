# Tasks: bugfix-stale-station-snapshot

- [x] 1. Test first (red): reducer tests and properties for a foreign session after a restore (P30, P33), Replay's own
  storage key. Record the real failure in `docs/KIRO_LOG.md`.
- [x] 2. Fix: `restored` marker and id check in `station-state.ts` and `station-step.ts`; `keepSnapshot: false` for Replay in
  `useStationRuntime.ts` and `useReplay.ts`; adjust the P29/P30/P33 simulations for a foreign session.
- [x] 3. Verify: web typecheck and tests, check-size, check-boundaries, e2e.
- [x] 4. Follow-up (idle station after a reload, 29 Nov 2026), test first: reducer examples and property P29b, the runtime view, and
  an e2e that reloads after a closed keen. Fix: `carriedStage` in `station-state.ts` and `station-step.ts`, the frame stage in
  `StationScreen.tsx`. The P29 simulation starts a new baseline at a reload (the idle meter starts again at 0). Record the real
  failures in `docs/KIRO_LOG.md`.
