<!-- draft: owner review -->
# Keen

**An operator on the line for scam calls.** Keen listens to a suspicious call from a second
device, follows the scam script stage by stage, speaks up on the call and brings the family in
before money moves. Kiroween 2026, Resurrection category.

## Summary for judges

Keen is a web app for older adults in India and their families. A second phone or laptop, the
**station**, sits beside a phone on speaker. It turns the call into text with the browser's own
speech recognition, hides numbers and personal details on the device, and tracks which step of a
scam script the caller has reached. When the call reaches isolation ("tell no one"), the station
speaks out loud and alerts the family. When the caller asks for money, an OTP or a screen share,
the family's phones play the keen and offer **Hang up now**.

### The 2-minute judge path

No login, no install, no microphone needed.

1. Open https://keen.keen-operator.workers.dev/replay and pick a call.
2. When Replay offers the family view, open it in a second tab. This is the séance, the view a
   guardian sees.
3. Play the call. It runs through the real engine and real model calls, labelled
   "Replay: real engine, recorded call".
4. Watch the station meter rise, the cut-in at stage 3, the taar arriving in the family tab, and
   the keen at stage 5. Press **Hang up now** in the family tab and watch the station ask the user
   to hang up.

Also worth a look:

- `/graveyard`: owner-approved "tombstones" of caught scripts.
- `/rehearsal`: practise against a ghost caller.
- `/lab`: live telemetry of the model calls (provider, outcome, latency, degraded share).

Replay never sends a Telegram message, so a practice call never alarms a real family (D52).

## The problem

Phone scams in India follow a script. The caller claims authority (police, a bank, customs),
accuses ("a parcel in your name holds drugs"), isolates ("tell no one, do not cut the call"),
pressures, then extracts: an OTP, a screen share, a transfer to a "safe account". The number
changes every day. The script does not. The scam works because the victim is alone on the line,
sometimes for hours.

A warning on a screen does not break that isolation. Keen acts on the call itself (D3).

## How Keen works

| Term | What it does |
|---|---|
| Station | The second device beside the phone on speaker. It listens with the browser's Web Speech API in English, Hindi or Tamil. |
| Possession meter | Five stages: 1 Authority, 2 Accusation, 3 Isolation, 4 Pressure, 5 Extraction. The station shows a plain label first ("Asking for money"). |
| Rite card | One counter-line per stage, large, that the user can say aloud ("I will call back on the official number"). |
| Cut-in | At stage 3 the station speaks out loud, so the caller hears that the victim is not alone. It says "your family has been alerted" only after a guardian really was. |
| Guardian | A family member paired with the station once, during setup (D14). |
| Taar | The alert a guardian gets, short like an Indian telegram. It arrives on the open séance page and as a Telegram message from @KeenOperatorBot, so a guardian whose page is closed still gets it. |
| Séance | The guardian's live view: redacted transcript, stage, risk and **Hang up now**, which tells the station to ask the user to hang up. |
| The keen | The stage-5 alert. The full keen plays on guardian screens. The station stays calm and plays the family's own recorded voice, the secret-word rite and the "come tomorrow" ward. |
| Replay | A recorded call fed through the real engine and real model calls. |
| Graveyard | Tombstones of caught scripts. A tombstone holds a family, stages and explanation keys, never words (D85). |
| Rehearsal | Practice against a ghost caller built from reviewed training scripts (D87). |

The model never decides. A language model (Groq, then Workers AI) only proposes typed signals from
a closed list, each with a quote from the redacted text. A pure rule engine checks every quote and
sets the stage and risk. If both models are busy or out of free quota, the on-device word list
carries on and the screen shows a "less help" badge.

Keen warns. It never hangs up, dials, pays or blocks anything for the user.

## The resurrection

Before automatic exchanges, a human operator sat on every call. She could hear trouble and plug in
help. Keen brings that role back as software. The name comes from Irish folklore: the banshee
keens to warn her own family of a coming loss. Keen keens before the loss, and only to the family
the station belongs to.

The look is a Madras telephone exchange on the night shift: jack lamps show which guardians are
present, a seated cord means a guardian has joined, and at stage 5 the screen becomes a
black-bordered mourning card. The elder's station gets calmer as the call gets worse. The family's
view gets more haunted.

## How Kiro built it

18 <!-- claim: kiro.specs.total --> specs (11 <!-- claim: kiro.specs.feature --> feature specs and 7 <!-- claim: kiro.specs.bugfix --> bugfix specs), 9 <!-- claim: kiro.hooks.files --> hook files, 8 <!-- claim: kiro.agents.total --> project agents,
10 <!-- claim: kiro.steering.total --> steering files, a project MCP server (keen-mcp, 7 <!-- claim: keen_mcp.tools --> tools) and a Power. The feature specs hold
124 <!-- claim: kiro.requirements.total --> requirements, and the property catalogue has 60 <!-- claim: kiro.properties.total --> correctness properties. See [docs/KIRO.md](docs/KIRO.md).
Decisions, each with the rejected option, are in [docs/DECISIONS.md](docs/DECISIONS.md). Property
failures and mutation checks are logged in [docs/KIRO_LOG.md](docs/KIRO_LOG.md). Every count in
this README and in KIRO.md comes from [docs/claims.json](docs/claims.json), computed from the
repository by `node scripts/claims.mjs`. The marker next to each number names its claim.
### Tour of .kiro
| Folder | What is in it | Open this first |
|---|---|---|
| `.kiro/steering/` | 10 <!-- claim: kiro.steering.total --> files: 4 <!-- claim: kiro.steering.inclusion.always --> always on (product, tech, structure, safety and privacy), 4 <!-- claim: kiro.steering.inclusion.fileMatch --> loaded by file pattern, 1 <!-- claim: kiro.steering.inclusion.auto --> auto (property-test honesty), 1 <!-- claim: kiro.steering.inclusion.manual --> manual (release audit) | [`safety-privacy.md`](.kiro/steering/safety-privacy.md) |
| `.kiro/specs/` | 18 <!-- claim: kiro.specs.total --> spec folders: 9 <!-- claim: kiro.specs.requirements_first --> requirements-first and 2 <!-- claim: kiro.specs.design_first --> design-first feature specs, and 7 <!-- claim: kiro.specs.bugfix --> bugfix specs. Feature specs hold `requirements.md`, `design.md` and `tasks.md`; bugfix specs hold `bugfix.md` and `tasks.md` | [`scam-engine/requirements.md`](.kiro/specs/scam-engine/requirements.md); a bugfix spec: [`bugfix-secret-word-mask/bugfix.md`](.kiro/specs/bugfix-secret-word-mask/bugfix.md) |
| `.kiro/hooks/` | 9 <!-- claim: kiro.hooks.files --> files with 12 <!-- claim: kiro.hooks.entries --> hook entries: guards that block a secret, a held-out edit or an ignored `.kiro`, size and parity checks on save, a session-start status load, a task log and the summon-a-ghost agent hook | [`secret-guard.json`](.kiro/hooks/secret-guard.json) |
| `.kiro/agents/` | 8 <!-- claim: kiro.agents.total --> project agents (builder, architect, scribe, accessibility, privacy and security reviewers, a release auditor and the red-team scammer) with prompts in `agents/prompts/` | [`red-team-scammer.json`](.kiro/agents/red-team-scammer.json) |
| `.kiro/settings/mcp.json` | MCP servers `context7`, `cloudflare-docs`, `playwright` and Keen's own `keen` | [`mcp.json`](.kiro/settings/mcp.json) |
| `.kiro/reports/` | Dated audit and review reports: accessibility, integration review, privacy (a builder-lane run and an independent run), red-team and security review | [`privacy-audit-independent-2026-11-29.md`](.kiro/reports/privacy-audit-independent-2026-11-29.md) |
| `powers/keen/` | A Kiro Power: `plugin.json`, `mcp.json` and the `add-scam-family` skill | [`SKILL.md`](powers/keen/skills/add-scam-family/SKILL.md) |
| `packages/mcp/` | keen-mcp, the stdio MCP server over the engine, with 7 <!-- claim: keen_mcp.tools --> tools | [`src/server.ts`](packages/mcp/src/server.ts) |

## Architecture

```
station (browser)                    Cloudflare Worker "keen"              guardian (browser, Telegram)
Web Speech -> mask -> redact  --->   /api/analyze -> Groq | Workers AI
-> engine step -> hold-back          SessionRoom (Durable Object)  --->   séance page
                              <--->  /ws/sessions/:id                      Telegram @KeenOperatorBot
                                     D1: stations, guardians, telemetry
```

One Worker on the Cloudflare free plan serves the web app, the API and the session room. Details in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Honest limits

- Keen hears the call only through the phone's speaker, on a second device.
- On Chrome, live speech recognition runs through Google's speech service. Keen stores no call audio. The only audio it keeps is the family message you record, on the station.
- It warns and can be wrong. It never hangs up for the user.
- It is not legal advice and does not replace reporting to 1930 or cybercrime.gov.in.
- Redaction is a set of fixed rules and can miss things. The known gaps are listed in
  [docs/PRIVACY.md](docs/PRIVACY.md).
- Hindi and Tamil interface strings were drafted with a model and are awaiting a fluent speaker's
  review. Until then the public build shows English in their place. Tamil live listening stays off
  until it is checked on a real device; a Tamil screen listens in English and says so (D33).

## Privacy in short

Audio never reaches Keen. Numbers and identifiers are replaced with tokens on the device, and again
in the Worker, before any text goes to a model. The call transcript lives in memory and in the
session room, which deletes its storage when the call ends or after 60 minutes. The database holds
no transcript and nothing about the caller. The secret word and the family recording never leave
the station. Full details: [docs/PRIVACY.md](docs/PRIVACY.md).

## Numbers

Every figure here comes from [docs/claims.json](docs/claims.json).

| Claim id | Value |
|---|---|
| `corpus.total` | 120 <!-- claim: corpus.total --> synthetic call scripts |
| `corpus.train` | 58 <!-- claim: corpus.train --> in the training split |
| `corpus.dev` | 31 <!-- claim: corpus.dev --> in the development split |
| `corpus.heldout` | 31 <!-- claim: corpus.heldout --> in the held-out split |
| `corpus.families` | 8 <!-- claim: corpus.families --> scam families, plus benign look-alikes (D7) |
| `kiro.specs.total` | 18 <!-- claim: kiro.specs.total --> spec folders, of which 7 <!-- claim: kiro.specs.bugfix --> are bugfix specs |
| `git.commits.total` | 377 <!-- claim: git.commits.total --> commits, counted at commit `d0f00d7` <!-- claim: git.commit -->. Later commits are not counted |

The repository counts (specs, hooks, steering, agents, tools, commits) are computed from the
repository, not typed. `node scripts/claims.mjs` rewrites them, and `node scripts/claims.mjs
--check` reports repository facts that no longer match.

The scripts cover the 8 <!-- claim: corpus.families --> scam families above and benign look-alikes (D7). Held-out evaluation has not run
yet (`docs/eval/heldout-runs.json` lists no runs). Its results will be published as measured,
whatever they are.

## Run it locally

Requirements: Node 24, pnpm 12, and macOS for the Keychain-based secret scripts.

```sh
pnpm install
pnpm secrets:sync     # writes apps/worker/.dev.vars from the macOS Keychain (keen.* entries)
pnpm dev              # web on :5173, Worker on :8787
pnpm test
```

`pnpm secrets:check` lists which secrets are present. The secret names are in
`apps/worker/.dev.vars.example`. Every route except `/api/health` needs `LINK_HMAC_KEY`, and the
Telegram webhook also needs `TELEGRAM_WEBHOOK_SECRET`. Other checks: `pnpm typecheck`, `pnpm check-size`, `pnpm secret-scan`, `pnpm build`.

## Repository layout

| Path | What it is |
|---|---|
| `apps/web` | Vite + React PWA: station, setup, séance, Replay, Graveyard, Rehearsal, `/lab` |
| `apps/worker` | Cloudflare Worker: Hono routes, session room, D1 migrations |
| `packages/engine` | Pure TypeScript engine: redaction, signals, fusion, stages, lexicons, prompts |
| `packages/corpus` | Synthetic, labelled call scripts and their datasheet |
| `packages/mcp` | keen-mcp, a stdio MCP server over the engine |
| `powers/keen` | A Kiro Power packaging keen-mcp and an add-a-scam-family skill |
| `scripts` | Secrets, repo checks, evaluation and Kiro hook scripts |
| `tests/e2e` | Playwright and axe |
| `.kiro` | Steering, specs, hooks, agents, MCP settings and audit reports |

## License

Code: MIT (`LICENSE`). Corpus: CC BY 4.0 (`packages/corpus/LICENSE`).

## If you are on a scam call

Many people get these calls. You have done nothing wrong.

- You can hang up and call back on an official number.
- In India, call **1930** or report at **cybercrime.gov.in**.
- To check with your bank, call the number printed on your card.
