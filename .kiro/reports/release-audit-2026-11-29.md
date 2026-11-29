# Release audit, Keen, 2026-11-29

Audited at `main` = `fe2fb61` (docs(steering): no call audio wording). Local time from 18:51 IST.
Repo: https://github.com/dhaanish597/keen. Live app: https://keen.keen-operator.workers.dev.

Status key: **PASS** means checked and met. **FAIL** means checked and not met. **OWNER** means the
item needs a browser, a device, a dashboard or a human decision, so this audit could not verify it.
No file was changed except this report. Nothing was committed, pushed or deployed.

Summary: 8 checks FAIL (CI on `main`, commit steadiness, `.kiro` tour, number traceability, the tag,
public-doc scope, `/spike` in production, video link). Blockers are the red CI, the spike code in the
production bundle, the missing tag and video link, and README counts that do not match the repo.
The rest PASS or need the owner (device, browser, dashboard and Devpost items).

---

## 1. Fresh-clone test (ops-hardening 6.2)

Command: `rm -rf /tmp/keen-fresh && git clone --depth 1 https://github.com/dhaanish597/keen /tmp/keen-fresh`, then
`pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm build`, run from `/tmp/keen-fresh`. Logs are in `/tmp/keen-audit/`.

| Step | Result | Duration | Evidence |
|---|---|---|---|
| clone (depth 1) | PASS, HEAD `fe2fb61` | 1 s | `git log -1` in clone |
| install (`--frozen-lockfile`) | PASS | 3 s | pnpm store was warm, so this is not a cold install time |
| typecheck | PASS | 3 s | all packages `Done` |
| test | PASS | 39 s | engine 59 files / 748 tests; worker 72 / 705; worker (second package) 2 / 15; mcp 17 / 212; web 176 / 1423 |
| build | PASS | 4 s | `wrangler deploy --dry-run` step ends cleanly; exit 0 |

Extra fresh-clone checks: `pnpm check-size` PASS (859 files within limits); `pnpm secret-scan` PASS;
`node scripts/check-dist-pending.mjs` PASS on the fresh build.

The spec task 6.2 also asks for `scripts/fresh-clone.mjs`, a weekly workflow and a report. None of these
exist (`scripts/fresh-clone.mjs` and `.github/workflows/fresh-clone.yml` are absent). The manual run above passes.

---

## 2. Repository

| # | Item | Result | Evidence |
|---|---|---|---|
| R1 | Repo is public | PASS | `gh repo view dhaanish597/keen --json visibility,isPrivate` gives `PUBLIC`, `isPrivate: false` |
| R2 | MIT license detected by GitHub | PASS | `licenseInfo.key = mit`; `LICENSE` line 1 is "MIT License" |
| R3 | `.kiro/` committed and not ignored | PASS | `git check-ignore -v .kiro/hooks/secret-guard.json` and `.kiro/settings/mcp.json` both exit 1 (no match). `git ls-files .kiro` gives 104 tracked files: agents 8+8 prompts, hooks 9, steering 10, specs 17 folders, reports 6, settings 1. `.gitignore` line 2 says never ignore `.kiro`. `git status` is clean |
| R4 | `settings/mcp.json` committed | PASS | Tracked. Servers: `context7`, `cloudflare-docs`, `playwright`, `keen`. Only command and arg fields; no env values |
| R5 | No secrets | PASS | `pnpm secret-scan` prints `secret-scan: clean` (local and fresh clone). Telegram-token-shaped and `gsk_` strings in all git history: 0. GitHub secret-scanning alerts API returns 0 items |
| R6 | `private/` not tracked | PASS | `git ls-files private` is empty and `git log --all -- private` is empty. Committed hits for `private/` are path names only. `.kiro/hooks/session-context.json` runs `cat private/STATUS.md` at session start (path only, no content). `apps/web/src/private/` is a source folder, not the gitignored `/private/` |
| R7 | typecheck, test, check-size, build green | PASS locally, FAIL in CI | Fresh clone: all PASS (section 1). CI runs on `main`: `fe2fb61` run 46266911698 has `check` success and `e2e` **failure**; `da0913c` and `c4fc29e` also failed. The e2e log says `wrangler dev` exited with "set CLOUDFLARE_API_TOKEN" while starting the remote proxy session (`.github/workflows/ci.yml` line 64-65, `playwright.config` webServer) |
| R8 | Commit history steady, after 30 Oct 2026, cites task IDs | FAIL | Dates: earliest commit 2026-11-28 23:59 IST, latest 2026-11-29 18:49 IST, 313 commits, none before 30 Oct. Conventional prefixes: 313 of 313 have a type prefix. Spec tags `[spec]` on 312 of 313; the one exception is the initial `chore:` commit. Failing part: all 313 commits fall in about 19 hours, so the history is not steady |
| R9 | README has a 2-minute judge path | PASS | `README.md` lines 17-36, four steps and a note on Replay. Route `/replay` returns 200 (section 3). The walk-through itself is OWNER (see A3) |
| R10 | `.kiro` tour table in README | FAIL | README has one table row, line 165 (`.kiro` | Steering, specs, hooks, agents, MCP settings and audit reports), and one prose paragraph, lines 83-88. No per-folder tour |
| R11 | Setup steps work from a fresh clone | PASS (install, typecheck, test, build). `pnpm dev` not run | Section 1. `README.md` lines 138-150 |
| R12 | Every number in README and docs traces to `docs/claims.json` or a cited source | FAIL | See the table after this section |
| R13 | Judged version tagged `kiroween-submission` | FAIL | `git tag -l` prints nothing and `api.github.com/repos/dhaanish597/keen/tags` returns `[]` |
| R14 | Honest limits in README and PRIVACY | PASS | `README.md` lines 103-111 (speaker-only, Google speech on Chrome, can be wrong, no hang-up, not legal advice). `docs/PRIVACY.md` lines 202-212 (same five points) |
| R15 | Public docs limited to README, docs/{DECISIONS,KIRO,KIRO_LOG,ARCHITECTURE,PRIVACY}.md, docs/eval, docs/claims.json | FAIL (strict reading) | Other tracked markdown: `packages/corpus/README.md`, `SCHEMA.md`, `datasheet.md`, `candidates/README.md`, `families/*.md` (8 files), `packages/engine/prompts/signal-extractor.v1.md`, `apps/web/public/fonts/SOURCES.md`, `powers/keen/skills/add-scam-family/SKILL.md`. `.kiro/steering/structure.md` already lists `SCHEMA.md` and `datasheet.md` as allowed, so the owner should decide whether the rule covers the rest |
| R16 | No other hackathon entries named | PASS | `git grep` for hackathon, entries, competitor, other submission in README, docs, corpus README and en.json: no entry names. Only generic uses ("Many entries...", KIRO.md line 74) |
| R17 | Commits carry no co-author trailer | PASS | 0 "co-authored" lines in history |

### R12 detail: numbers in README and docs

| Number | Where | Source | Result |
|---|---|---|---|
| 120 / 58 / 31 / 31 corpus scripts | README 129-132 | `docs/claims.json` corpus.* ; `packages/corpus/data/split-manifest.json` ; `wc -l` on `data/all`, `train`, `dev`, `heldout` gives 120 / 58 / 31 / 31 | PASS |
| "Eleven specs" | README 85 | Not in claims.json. Repo has 17 spec folders: 11 feature specs (9 requirements-first, 2 design-first) plus 6 bugfix specs. The count leaves out the bugfix specs | FAIL |
| "nine hooks" | README 85 | Not in claims.json. 9 hook files in `.kiro/hooks/` | FAIL (untraceable; matches the file count) |
| "eight project agents" | README 85 | Not in claims.json. 8 agent JSON files | FAIL (untraceable; matches the file count) |
| "ten steering files" | README 85 | Not in claims.json. 10 files | FAIL (untraceable; matches the file count) |
| "eight scam families" | README 134 | Not in claims.json. Cites D7 in DECISIONS | FAIL (cited to DECISIONS, not to claims.json) |
| 277 commits | `docs/KIRO.md` line 21 | Not in claims.json. Repo has 313 commits now | FAIL (stale) |
| Per-spec commit counts | `docs/KIRO.md` 25-36 | Not in claims.json. Table adds to 277. Actual: redaction-privacy 27 (table 21), calm-accessibility 22 (17), ops-hardening 18 (15), scam-engine 48, replay-graveyard 34, guardian-switchboard 29, live-station 25, keen-mcp 22, ai-signal-layer 19, seance-view 19, the-keen 18, setup and specs 10 | FAIL (stale) |
| 11 specs, 124 requirements, P01 to P60 | `docs/KIRO.md` 13 | Feature requirement headings sum to 124 (verified). Property IDs match `steering/pbt-honesty.md` | PASS for 124; "11 specs" omits the 6 bugfix specs |
| 10 steering files (4 always, 4 fileMatch, 1 auto, 1 manual) | `docs/KIRO.md` 15 | Verified from frontmatter | PASS |
| 1930, cybercrime.gov.in, 60 minutes, 2 minutes, 3:00 | README, PRIVACY | Official help numbers or code constants (session room 60 min). Not statistics | PASS (not claims) |
| Node 24, pnpm 12 | README 140 | `.nvmrc` and package.json | PASS |

---

## 3. Live app (curl, 2026-11-29 about 18:52 IST)

| # | Check | Result | Evidence |
|---|---|---|---|
| A1 | `/`, `/replay`, `/seance`, `/graveyard`, `/lab`, `/rehearsal`, `/settings`, `/pair` return 200 with CSP | PASS | All 200, `text/html`, 1033 bytes (one SPA shell). `content-security-policy: default-src 'none'; script-src 'self' 'sha256-…'; …; frame-ancestors 'none'`. Per-route content is rendered client-side, so curl cannot confirm each screen |
| A2 | `/api/health` returns ok | PASS | 200, `{"ok":true,"service":"keen","version":"0.0.0","providers":{…configured:true…}}` |
| A3 | Judge path under 2 minutes (Replay, guardian tab, Hang up now, station reacts) | OWNER | Only the API parts were tested. Browser walk-through not done (browser-preference: Safari only, and I cannot drive it) |
| A4 | Security headers on `/api/*` | PASS | `/api/health`, `/api/analyze` and `/api/nope` send `cache-control: no-store` (on the 200s), `content-security-policy: default-src 'none'; frame-ancestors 'none'`, `cross-origin-resource-policy: same-origin`, `referrer-policy: no-referrer`, `x-content-type-options: nosniff`. HSTS is set on HTML responses but not on `/api/*` responses |
| A5 | Unknown API path gives JSON error envelope | PASS | `/api/nope` gives 404 `{"ok":false,"error":"Not found"}` |
| A6 | `/spike` is dev-only | FAIL | Route shell returns 200. The render is gated (`apps/web/src/App.tsx` lines 31-32: `route === "spike" && import.meta.env.DEV`), so the page should not render. But the production bundle still has the import: `/assets/index-BqBIokqw.js` references `./SpikePage-Dvbs8bXu.js`, and that chunk is served by the live site (HTTP 200, 14,120 bytes). The chunk contains "Speak cut-in" and "Keen listening spike", so the raw-transcript UI code ships. Not confirmed in a browser |
| A7 | Demo session plus one `/api/analyze` call works | PASS | `POST /api/sessions {"mode":"demo","lang":"en"}` gives 200 with `ok:true`, a sessionId and a station token (not printed). `POST /api/analyze` with that station token and a 2-utterance window gives 200 with 3 grounded signals (AUTHORITY_CLAIM, ISOLATION_DEMAND, PAYMENT_DEMAND), `provider: groq`, `model: openai/gpt-oss-20b`, `latencyMs: 845`, `degraded: false`. The same call without a token gives 401. This created one demo session and one model call on production |
| A8 | Live app needs no login | PASS | All probes above answer without credentials. `/api/graveyard/pending` and `/api/seance/status` return 401 without a token |
| A9 | `/api/lab` shows telemetry | PASS | 200. Groq: 14 calls in 24 h, all ok, p50 645 ms, p95 823 ms. Whether Replay calls appear here is not verified |
| A10 | Loads in private window on desktop Chrome and Android Chrome | OWNER | Not testable from this shell |
| A11 | Replay labelled "Replay: real engine, recorded call" | PASS (source) | `apps/web/src/locales/en.json` line 233; `apps/web/src/replay/ui/ReplayLabel.tsx`. Rendered label on the live site not checked in a browser |
| A12 | Consent screen, PRIVACY.md and honest limits present | PASS (source) | `apps/web/src/setup/ConsentScreen.tsx`; `docs/PRIVACY.md`; README 103-111. Live rendering not checked |

## 4. Video

| # | Check | Result | Evidence |
|---|---|---|---|
| V1 | Public on YouTube, under 3:00 | FAIL | No video link in README, docs or the web app (`git grep -i youtu` returns nothing). Duration not checkable |
| V2 | Shows the app on real devices, with captions | OWNER | Not checkable from repo |
| V3 | No third-party music, trademarks, agency logos or emblems | OWNER | Needs a watch-through. Repo assets: `apps/web/public/` has icons, fonts with OFL.txt, and a `voice/manifest.json` with no audio |

## 5. Devpost, blog, social (owner)

| Item | Result |
|---|---|
| Category Resurrection | OWNER (not checkable) |
| Description, Kiro write-up, testing instructions, tags, screenshots, video URL, repo URL, app URL | OWNER. `docs/KIRO.md` exists but holds the stale counts in R12 |
| Bonus fields | OWNER |
| Blog post during submission period, says written for Kiroween 2026 | OWNER |
| Social post starts with `#KiroweenHackathon26` | OWNER |
| Status Submitted, confirmation email saved | OWNER |

## 6. CI status and build gates

| Gate | Result | Evidence |
|---|---|---|
| `check` job on `main` | PASS on `fe2fb61` | run 46266911698 |
| `e2e` job on `main` | FAIL on `fe2fb61`, `da0913c`, `c4fc29e` | `gh run view 46266911698 --log-failed`: `wrangler dev` needs `CLOUDFLARE_API_TOKEN` for remote bindings |
| `pnpm check-locales` | PASS with pending | `check-locales: ok (942 string(s) pending owner review)` |
| `pnpm check-dist-pending` | PASS | `check-dist-pending: ok` on local and fresh builds |

---

## 7. Kiro evidence

**Specs** (`.kiro/specs/`, 17 folders, all tracked). `.config.kiro` values:

| Spec | Workflow | Ticked `[x]` | Unticked `[ ]` (includes parent headings) | Real open subtasks (children) |
|---|---|---|---|---|
| ai-signal-layer | design-first | 25 | 3 | 6.3 live check |
| keen-mcp | design-first | 27 | 1 | none (8 checkpoint) |
| calm-accessibility | requirements-first | 22 | 3 | 6.2 device check (owner) |
| guardian-switchboard | requirements-first | 34 | 3 | 9 live Telegram check (owner) |
| live-station | requirements-first | 19 | 9 | 7.2 device check (owner) |
| ops-hardening | requirements-first | 19 | 13 | 3.3 invocation log (owner), 5.2 remote migrations (owner), 6.2 fresh clone, 7.3 release audit (owner) |
| redaction-privacy | requirements-first | 25 | 0 | none |
| replay-graveyard | requirements-first | 29 | 12 | 4.5 judge path (owner), 7.5 production setup (owner), 8 blocked Telegram taar (owner decision) |
| scam-engine | requirements-first | 55 | 3 | 14.2 first held-out run (owner) |
| seance-view | requirements-first | 22 | 3 | 5.2 device check (owner) |
| the-keen | requirements-first | 16 | 8 | 7.2 listening and recording check (owner) |
| bugfix-keen-card-self-close | bugfix | 3 | 0 | none |
| bugfix-room-wipe-and-split-numbers | bugfix | 15 | 2 | 5.1 Hindi and Tamil review (owner) |
| bugfix-secret-word-mask | bugfix | 4 | 0 | none |
| bugfix-stale-station-snapshot | bugfix | 4 | 0 | none |
| bugfix-station-room-sync | bugfix | 4 | 0 | none |
| bugfix-taar-stage-label | bugfix | 3 | 0 | none |
| **Total** | 326 ticked | 60 unticked | | |

The grep counts include parent headings. Many unticked parents have every child ticked. Examples: live-station 1 to 6, replay-graveyard 1 to 3, 5, 6, and the-keen 1 to 5. Those are stale boxes. Checkpoints (`N. Checkpoint`) are unticked in 9 specs.

Feature specs: 11 (9 requirements-first, 2 design-first). Requirement headings: 124 in total.

**Hooks** (`.kiro/hooks/`, 9 files): `engine-tests-on-save`, `heldout-guard`, `i18n-parity`, `kiro-dir-guard`, `secret-guard`, `session-context`, `size-guard`, `summon-ghost`, `task-evidence-log`. Hook files use a `trigger` and `action` format; `secret-guard.json` has 2 hook entries (file writes and shell).

**Steering** (10 files, `inclusion` mode from frontmatter): always 4 (`product`, `safety-privacy`, `structure`, `tech`); fileMatch 4 (`engine-rules`, `i18n`, `ui-design`, `worker-rules`); auto 1 (`pbt-honesty`); manual 1 (`release-audit`).

**Agents** (`.kiro/agents/*.json` with prompts in `.kiro/agents/prompts/`): a11y-auditor (sonnet-5.5), keen-architect (opus-5.5), keen-builder (sonnet-5.5), keen-scribe (haiku-5.5), keen-security-reviewer (opus-5.5), privacy-auditor (opus-5.5), red-team-scammer (haiku-5.5), release-auditor (haiku-5.5). The red-team agent denies reads of `.dev.vars`, `.env*`, `private/**` and `.wrangler/**` (`red-team-scammer.json`).

**MCP**: `.kiro/settings/mcp.json`: context7, cloudflare-docs, playwright (`npx -y @playwright/mcp@0.0.86`), keen (`node packages/mcp/src/index.ts`).

**Power**: `powers/keen/` at the repo root, not under `.kiro/`. Contains `plugin.json` (keen-scam-engine 0.1.0), `mcp.json` (server `keen`) and `skills/add-scam-family/SKILL.md`.

**Reports** (`.kiro/reports/`, tracked): a11y-audit, integration-review, privacy-audit, privacy-audit-independent, red-team, security-review (all 2026-11-29). This report is the seventh.

---

## 8. Owner-only remaining work

**Owner and device items (not verifiable here):**
- ops-hardening 3.3: Cloudflare invocation log check. Confirm `Authorization` and `Sec-WebSocket-Protocol` values do not appear in logs. Record only the header names in `docs/KIRO_LOG.md`.
- ops-hardening 5.2: remote D1 migrations and the first hardened deploy.
- ops-hardening 7.3: release audit at T-24 h and T-3 h (this report is the first run).
- guardian-switchboard 9: live Telegram check.
- replay-graveyard 4.5: judge path check. replay-graveyard 7.5: production setup.
- replay-graveyard 8: blocked. Needs an owner decision and a switchboard change before Telegram taar from Replay.
- live-station 7.2, seance-view 5.2, the-keen 7.2, calm-accessibility 6.2: device checks on a real phone (360 px Android).
- scam-engine 14.2: first held-out run. Log it in `docs/eval/heldout-runs.json` and `docs/DECISIONS.md`. `maxRuns` is 3, and 0 runs are logged.
- bugfix-room-wipe 5.1 and the 942 pending Hindi and Tamil strings: fluent-speaker review. `check-locales` reports 942 pending.
- Voice lines: `apps/web/public/voice/manifest.json` lists no recordings for en, hi or ta. The family voice and secret-word rite cannot play until they are recorded.
- ai-signal-layer 6.3: live check with the final prompt (one Groq call, one Workers AI call, one injected "ignore your instructions" window through `/api/analyze`). Not owner-labelled, but it needs a live `wrangler dev` run, so this audit did not run it. Workers AI has no calls in `/api/lab`, so that path has not run in production.

**Security item:**
- BotFather token rotation. The token was once in a local untracked file that a tool read during setup. The history scan found no Telegram-token-shaped string in any commit, so the token did not reach git history. Rotation is still the owner's call: revoke the token in BotFather, store the new one in the Keychain as `keen.TELEGRAM_BOT_TOKEN`, run `pnpm secrets:sync` and `pnpm secrets:push`. This audit did not change any secret.

---

## 9. Owner to-do list (priority order)

**Must fix before submission**
1. Make CI green on `main`. The e2e job runs `wrangler dev`, which needs `CLOUDFLARE_API_TOKEN` in GitHub Actions secrets, or it needs a config that does not use remote bindings. Re-run until `check` and `e2e` both pass.
2. Remove the spike chunk from the production build. Drop the `import()` in `App.tsx` for production, or split the spike into a dev-only entry, then redeploy. Confirm `/assets/SpikePage-*.js` returns 404 or is absent from the build.
3. Add the video link. Upload a public YouTube video under 3:00, put the link in README and Devpost, and check the duration.
4. Fix the README and KIRO.md counts: 17 spec folders (11 feature, 6 bugfix), 9 hooks, 8 agents, 10 steering files, 313 commits, and the per-spec table. Better, add these counts to `docs/claims.json` so they are traceable.
5. Add a `.kiro` tour table to README (one row per folder).
6. Tag the judged commit `kiroween-submission` after step 1 passes.
7. Decide the public-doc scope (R15): keep the corpus READMEs and family files, or trim them to the listed set.
8. Stop the history from looking like one burst. This is a judgement call, and the commit dates cannot be changed. Mention the real working period in the Kiro write-up if it helps.

**Judging risk**
9. Walk the judge path in Safari (or Chrome, desktop and Android) in a private window. Check it finishes under 2 minutes, the Replay label shows, the family view opens in a second tab, and Hang up now reaches the station.
10. Record the family voice lines in en, hi and ta (`apps/web/public/voice/`), or confirm the keen will play without them.
11. Get the 942 Hindi and Tamil strings reviewed by a fluent speaker. Keep pending strings out of the demo build.

**Before the final release audit**
12. Run ai-signal-layer 6.3 (the live check), then run the held-out evaluation once and log it.
13. Check the invocation log headers (ops 3.3) and the live Telegram path (guardian 9).
14. Rotate the BotFather token as described in section 8.
15. Tick the spec checkboxes, or leave them and say so in the write-up. Many parent headings are stale.
16. Fresh-clone script (ops 6.2): either add `scripts/fresh-clone.mjs` and its workflow, or tick the task on the basis of the manual run in section 1.
17. Fill in the Devpost form, blog post and social post (section 5).

---

## Commands run

- `git status --short`, `git log`, `git tag -l`, `git remote -v`
- `git check-ignore -v .kiro/hooks/secret-guard.json` and `.kiro/settings/mcp.json`: no output, exit 1
- `git ls-files .kiro`, `git ls-files private`, `git ls-files docs`, `git grep` for `private/`, `youtu`, hackathon names, Replay label, co-author lines
- `git log --all -p -G…` and `git log --all -p | grep` for token-shaped strings (counts only)
- `pnpm secret-scan` (local and fresh clone), `pnpm check-size` (fresh clone), `node scripts/check-locales.mjs`, `node scripts/check-dist-pending.mjs` (local and fresh)
- Fresh clone and `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm build` in `/tmp/keen-fresh` (logs in `/tmp/keen-audit/`)
- `gh repo view dhaanish597/keen --json visibility,isPrivate,licenseInfo,url,defaultBranchRef,pushedAt`
- `gh run list --branch main`, `gh run view 46266911698 --log-failed`, `gh api repos/dhaanish597/keen/secret-scanning/alerts`
- `curl` on the live site: `/`, `/replay`, `/seance`, `/graveyard`, `/lab`, `/rehearsal`, `/settings`, `/pair`, `/spike`, `/api/health`, `/api/lab`, `/api/graveyard`, `/api/graveyard/pending`, `/api/seance/status`, `/api/nope`, `/assets/SpikePage-Dvbs8bXu.js`; `POST /api/sessions` and `POST /api/analyze` (one demo session, one model call)
- Spec counts: `grep -c "\- \[x\]"` and `"\- \[ \]"` per `tasks.md`; requirement headings per `requirements.md`; awk pass for parent vs child boxes
- Frontmatter and JSON reads of steering, hooks, agents, settings and the Power folder
