# Decisions

Each entry records what was decided, what was rejected and why. Newest last.

## D1. Name: Keen
The product is **Keen**. In Irish folklore the banshee *keens* (wails) to warn a family of a
coming loss; Keen does the same before a scam takes the money. "Banshee" stays as the folklore
character inside the product.
Rejected: "Banshee" as the product name (too common to be findable), "Bean Sí" (hard to say).

## D2. Category: Resurrection, reviving the telephone operator
Before automatic exchanges, a human operator sat on every call, could hear trouble and could
plug in help. Keen brings that role back as software on a second device beside the phone.

## D3. Keen acts on the call, not only on a screen
Phone scams work by keeping the victim alone. A warning screen alone does not break that. Keen
cuts in out loud, alerts family and lets them join the call.
Rejected: a post-call checker for pasted text or uploaded voice notes. Several existing tools
already do that, so it was cut to spend the time on in-call intervention.

## D4. $0 infrastructure, failing closed
Cloudflare free plan, Groq free tier, the browser's Web Speech API and the Telegram Bot API.
No card on any account, so overruns return errors instead of bills, and the app can stay live
for the whole judging period at no cost.
Rejected: AWS (Transcribe, Bedrock, Polly), which needs a card and bills on overrun.

## D5. One Cloudflare Worker serves everything
The Worker serves the built web app as static assets, the API and the session room (a Durable
Object). One deploy, one origin, no CORS.
Rejected: Cloudflare Pages plus a separate Worker. Cloudflare's docs call Workers the simpler,
recommended way to use Durable Objects; a split adds cross-origin setup.

## D6. Durable Objects on SQLite storage
Required on the Workers free plan. Declared with a `new_sqlite_classes` migration.

## D7. Eight scam script families
Digital arrest, courier/customs parcel, bank KYC/account freeze, investment group, electricity
disconnection, relative in trouble, tech support/remote access, job/task scam.
Rejected: twelve families. With a five-day build, depth per family beats coverage.

## D8. Secrets stay in the OS keychain
Secrets live in the macOS Keychain as `keen.<NAME>`. Scripts move them to `.dev.vars`
(gitignored, mode 600) and to `wrangler secret put` without printing them. A Kiro
`PreToolUse` hook blocks any write or shell command that contains a key format or the exact
value of a stored secret, and CI runs the same scan.
Rejected: a hand-edited `.env` file, which is easy to leak into a commit or a chat.

## D9. Hooks need Kiro's V3 agent engine
Standalone `.kiro/hooks/*.json` files fire in the IDE and in CLI V3 sessions. Headless CLI
runs default to the V2 engine and skip them, so every headless run uses
`--agent-engine v3 --trust-workspace`. Verified on 29 Nov 2026: in a live V3 session the
secret guard blocked a write containing a fake Groq-format key, and the `.kiro` guard blocked
appending `.kiro/` to `.gitignore`. Both exit with code 2, which blocks a `PreToolUse` call.

## D10. Project agents pin a model by job
| Agent | Model | Job |
|---|---|---|
| keen-architect | claude-opus-5.5 | design, engine rules, prompts |
| keen-builder | claude-sonnet-5.5 | implementation |
| keen-scribe | claude-haiku-5.5 | bulk drafts (corpus, fixtures) |
| privacy-auditor | claude-opus-5.5 | read-only privacy audit |
| a11y-auditor | claude-sonnet-5.5 | accessibility review |
| release-auditor | claude-haiku-5.5 | submission checklist |

Agents are JSON with the system prompt in `.kiro/agents/prompts/`. Kiro CLI 3.7 lists and
validates JSON agent configs but did not pick up Markdown ones.
Rejected: `"model": "auto"` everywhere, which hides the cost/quality trade-off per job.

## D11. Toolchain
TypeScript 7 (strict), pnpm workspaces, Vite 8 + React 19 + Tailwind 4 + vite-plugin-pwa,
Hono on Workers, Vitest 4 + fast-check for property tests, Playwright + axe for E2E.
Vitest 4 rather than 5 because the Workers test pool does not support Vitest 5 yet.
Dependencies are pinned to exact versions, and pnpm's release-age policy rejects any package
published in the last 24 hours.

## D12. Telegram channel deferred
Status on 29 Nov 2026: Telegram is not working in the desktop app, so the Telegram alert channel
is out of scope for now. The owner has said Telegram is not needed for now. Keychain entry `keen.TELEGRAM_BOT_TOKEN` and the bot
`KeenOperatorBot` (candidate from D20 in the build plan) are left for a later session.
Revisit when the desktop Telegram client works. Bot usernames are hard to change, so check it on
t.me before creating the bot.
