---
inclusion: always
---

# Structure

## Layout
```
apps/web/            Vite + React PWA. src/ holds screens, components, hooks; tests sit next to code (*.test.ts[x])
apps/worker/         Cloudflare Worker
  src/app.ts         Hono routes (no cloudflare:* imports, so plain Vitest can run them)
  src/index.ts       entry: default handler + Durable Object exports
  src/session-room.ts
  migrations/        numbered D1 SQL migrations
  test/
packages/engine/     pure scam-stage engine: src/, lexicon/*.json, prompts/*.md, test/
packages/corpus/     synthetic call scripts: data/{all,train,dev,heldout}/, SCHEMA.md, datasheet.md (CC BY 4.0)
packages/mcp/        keen-mcp: src/server.ts (createServer), src/index.ts (stdio entry), test/
scripts/             secrets.mjs, secret-scan.mjs, check-size.mjs, lib/, hooks/ (Kiro hook scripts)
tests/e2e/           Playwright + axe
.kiro/               steering/, specs/, hooks/, agents/ (+ prompts/), settings/mcp.json, reports/
docs/                DECISIONS.md, KIRO.md, KIRO_LOG.md (hook-written), ARCHITECTURE.md, PRIVACY.md, eval/, claims.json
private/             local only, gitignored
```

## Rules
1. Files ≤ 300 lines; non-test functions ≤ 40 lines. The size-guard hook and CI enforce this.
2. The engine is pure: no fetch, no storage, no `Date.now()` or `Math.random()` inside rule
   functions. Pass time and randomness in.
3. No corpus sentences, IDs or numeric thresholds in engine code. Phrases live in
   `packages/engine/lexicon/*.json`, weights and thresholds in `lexicon/weights.json`.
4. Every exported function has explicit types. No `any`; take `unknown` at boundaries and parse
   it with zod.
5. Immutable data: return new objects instead of mutating; use `readonly` types for shared data.
6. Handle errors explicitly. Never swallow one. The Worker answers `{ ok: false, error }` with a
   calm, user-facing message and logs context without caller text.
7. Every user-facing string goes through i18n keys (en, hi, ta).
8. Commits follow conventional commits and cite the spec task:
   `feat(engine): T3.2 stage state machine [scam-engine]`. One task per commit, pushed to `main`;
   parallel lanes work on branches and are merged.
9. Never edit `.gitignore` to ignore `.kiro` (a hook blocks it). Never commit `.dev.vars` or
   anything under `private/`, and never copy content from `private/` into a committed file.
10. `packages/corpus/data/heldout/` is read-only once the split exists.
11. Public docs are limited to the files listed under `docs/` above. They never name or compare
    against other hackathon entries.
