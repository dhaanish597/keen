---
inclusion: always
---

# Tech

## Stack (exact versions are pinned in each package.json)
| Layer | Choice |
|---|---|
| Language | TypeScript 7, strict, ESM. `erasableSyntaxOnly`: no `enum`, `namespace` or parameter properties; use `as const` objects and unions. `verbatimModuleSyntax`: use `import type` for types. Local imports carry the `.ts`/`.tsx` extension |
| Monorepo | pnpm 12 workspaces, Node 24 |
| Web | Vite 8, React 19, Tailwind 4 (tokens in `apps/web/src/index.css`), vite-plugin-pwa 2, motion, lucide-react |
| Worker | Cloudflare Workers + Hono 4. Durable Object `SessionRoom` (SQLite backend), D1 database `keen`, Workers AI binding `AI`, static assets binding `ASSETS` |
| Validation | zod 4 at every boundary. Shared schemas live in `@keen/engine` |
| Tests | Vitest 4 (the Workers test pool does not support Vitest 5 yet), fast-check 4 with `@fast-check/vitest`, Testing Library + jsdom, Playwright + axe |
| MCP | `@modelcontextprotocol/sdk` 1.32, stdio transport |
| CI | GitHub Actions: typecheck, test, check-size, secret-scan, build, `.kiro`-not-ignored |

## The $0 rule
Free plans only, with no card on any account, so overruns return errors instead of bills.
Never upgrade to Workers Paid, never add a payment method to Groq, never add a service that bills
on overrun. If a free limit blocks a feature, degrade along the fallback ladder and tell the owner.

## AI and speech
1. Groq free tier: `openai/gpt-oss-20b` with JSON output (confirm the exact ID in the Day 1 spike
   and record it in docs/DECISIONS.md).
2. Workers AI through the `AI` binding: a small instruct model (confirm the ID the same way).
3. Lexicon-only, flagged `degraded: true` and shown as a badge in the UI.

The model extracts typed signals; the rule engine decides. Live speech uses the browser's Web
Speech API (en-IN, hi-IN, ta-IN). There is no server-side transcription (D3).

Free limits to design for (check the dashboards before relying on them): Groq per-model request
limits with 429 on overrun; Workers AI 10,000 neurons/day; Durable Objects 100,000 requests/day.

## Deployment
- One Worker named `keen` serves the web build (`apps/web/dist`), `/api/*` and `/ws/*`
  (`run_worker_first`). Live at https://keen.keen-operator.workers.dev
- `pnpm deploy` builds the web app, then runs `wrangler deploy`.
- D1 migrations: `apps/worker/migrations/`, applied with
  `pnpm --filter @keen/worker run db:migrate:remote`.
- `compatibility_date` must not be newer than the bundled workerd runtime supports.

## Secrets
`GROQ_API_KEY`, `LINK_HMAC_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` (D12) and `GRAVEYARD_ADMIN_TOKEN`.
They live in the macOS Keychain as `keen.<NAME>` and move with
`pnpm secrets:check`, `pnpm secrets:sync` (writes `apps/worker/.dev.vars`) and
`pnpm secrets:push` (`wrangler secret put`). Never print, log, echo or paste a secret value, or
write one into any file; the secret-guard hook blocks it. `VITE_*` variables end up in the
browser bundle, so they are never secrets.

## Commands
`pnpm install` · `pnpm dev` (web :5173, Worker :8787) · `pnpm typecheck` · `pnpm test` ·
`pnpm check-size` · `pnpm secret-scan` · `pnpm build` · `pnpm deploy`

## Dependencies
Prefer the platform and existing dependencies. Add a package only when it saves real work, pin
the exact version (`pnpm --filter <pkg> add <dep>@<version>`) and say why in the task. pnpm's
release-age policy rejects packages published in the last 24 hours; choose an older version
rather than relaxing the policy.

## Environment notes
- Native addons must load: oxc-parser (check-size) and Vite's rolldown and lightningcss.
  "Cannot find native binding" means the Node on PATH cannot load addons; put a standard Node 24
  build first on PATH.
- Headless Kiro CLI runs need `--agent-engine v3 --trust-workspace`, or `.kiro/hooks` do not
  fire (D9).
