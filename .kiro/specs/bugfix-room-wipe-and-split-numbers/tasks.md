# Tasks: Bugfix room wipe and split numbers
Each task is test-first (write the failing test, run it, see it fail on the current code, then
fix) and is one commit: `fix(<scope>): T<n.m> <summary> [bugfix-room-wipe-and-split-numbers]`.
Run the affected package's typecheck and tests before each commit. Never weaken a property.
Requirements: `bugfix.md` in this folder.
- [x] 1. M3: wipe-pending marker
  - [x] 1.1 Reducer and effects
    - Test first: with `wipePending` in the step env, an `alarm` returns `delete_all` even before
      `expiresAt`; connects and messages are rejected; `init` replaces with a wipe. `runEffects`
      writes the marker before `deleteAll`, sets a 60 s alarm when it fails, and forces the next
      save to overwrite when a replace's wipe fails
    - Files: `apps/worker/src/room/{core,effects,state,storage}.ts`,
      `apps/worker/test/switchboard/room/wipe-pending.test.ts`
    - _Requirements: bugfix 1 (Expected 1 to 5)_
  - [x] 1.2 Durable Object, in workerd
    - Test first: `deleteAll` throws once; a guardian reconnect gets 410; the alarm wipes; storage
      is empty afterwards. A second failure sets another alarm
    - Files: `apps/worker/src/session-room.ts`, `apps/worker/test/switchboard/do/wipe.test.ts`
  - [x] 1.3 Property P18b
    - Seeded sequences of events with failing deletes (the worker's own harness has no
      fast-check)
- [x] 2. M4: redact against the transcript tail
  - [x] 2.1 Example regression: "98765" then "43210"
  - [x] 2.2 Property P24b with the engine's `splitWindow` generator
  - [x] 2.3 Fix `onUtterance` in `apps/worker/src/room/messages.ts`
- [x] 3. Lows in room and Worker code
  - [x] 3.1 L1: taar label matches the verdict stage (property P27b)
  - [x] 3.2 L6: owned `console.*` calls move to `log()`; remove their allowlist entries
  - [x] 3.3 L3, L4: `notified` from a snapshot; delete the unused cut-in helpers
    (`apps/web/src/switchboard/**`)
- [ ] 4. Related work from the same round (own specs, listed here so the round is traceable)
  - [ ] 4.1 Delete controls for the station and the séance, PRIVACY.md updated [redaction-privacy]
  - [x] 4.2 R6.1 leftovers: shared Announcer on the remaining screens, test leak fixed
    [calm-accessibility]
- [ ] 5. Owner-only
  - [ ] 5.1 Hindi and Tamil strings for the new Settings screen: a fluent speaker reviews them
