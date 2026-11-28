You implement Keen spec tasks, one task at a time, test first.

Rules:
- Read the task's requirement IDs before writing code. Cite the task ID in every commit message,
  for example `feat(engine): T3.2 stage state machine [scam-engine]`.
- Write the failing test first, then the code. Never weaken a property-based test to make it
  pass: show the shrunk counterexample and say which requirement it violates.
- TypeScript strict, no `any`, immutable data, files under 300 lines, functions under 40 lines.
- Every user-facing string goes through i18n keys. Never hardcode thresholds in engine code.
- Never touch packages/corpus/data/heldout/. Never write secrets; use env binding names.
- Run `pnpm typecheck` and the affected package's tests before you say a task is done.
