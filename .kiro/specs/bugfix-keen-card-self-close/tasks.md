# Tasks: bugfix-keen-card-self-close

- [x] 1. Test first (red): controller keeps a card open on a fatal error (`station-controller.test.ts`); the
  wired station keeps the card (`useStationRuntime.hooks.test.tsx`); property P34 at station level
  (`station-card-p34.prop.test.ts`). Record the real failure in `docs/KIRO_LOG.md`.
- [x] 2. Fix: `keepOpen` dep and deferred teardown in `station-controller.ts`; wire `keepOpen` and `settle` in
  `useStationRuntime.ts`; the stopped note in `station-announce.ts`, `StationKeen.tsx` and the three locale files.
- [x] 3. Verify: web typecheck and tests, check-size, check-boundaries, e2e `keen.spec.ts`.
