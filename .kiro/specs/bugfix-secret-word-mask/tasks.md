# Tasks: bugfix-secret-word-mask
- [x] 1. Spec: bugfix.md (Current, Expected, Unchanged, root cause) and this list.
- [x] 2. Test first (red): P36 extended (other-script spelling, one-letter misspelling, split across two finals, unreadable store),
  mask examples, matcher, phonetic key, store (three spellings, v1 record, bad record), hold-back guard, runtime fail-closed, setup step.
  Record the real failures in `docs/KIRO_LOG.md`.
- [x] 3. Fix: store (three spellings, bad record is an error), matcher and phonetic key, `maskWindow`, hold-back guard, runtime secret
  states, station hook (retry once, retry every 15 s), setup step, calm "could not load" line, locale keys (hi and ta drafts pending).
- [x] 4. Verify: typecheck and tests, check-size, check-boundaries, check-locales, check-csp, build, Playwright.
