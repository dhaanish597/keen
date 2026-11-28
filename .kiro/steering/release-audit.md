---
inclusion: manual
---

# Release audit (run with /release-audit)

Run every check, record the command you used and its result, and write a pass/fail table to
`.kiro/reports/release-audit-<date>.md`. Report facts; fix nothing during the audit.

## Repository
- [ ] Repo is public and GitHub detects the MIT license in the About sidebar (`gh repo view --json licenseInfo`)
- [ ] `.kiro/` is committed and not ignored (`git check-ignore .kiro/hooks/secret-guard.json` prints nothing), with steering, specs (including bugfix and quick specs), hooks, agents, `settings/mcp.json` and reports
- [ ] No secrets: `pnpm secret-scan` is clean and GitHub secret scanning shows no alerts
- [ ] Nothing under `private/` is tracked (`git ls-files private` is empty), and no committed file quotes it
- [ ] `pnpm typecheck`, `pnpm test`, `pnpm check-size` and `pnpm build` pass, and CI is green on `main`
- [ ] Commit history is steady, every commit is after 30 Oct 2026, and commits cite task IDs
- [ ] README has the 2-minute judge path, a `.kiro` tour table and setup steps that work from a fresh clone
- [ ] Every number in README and docs traces to `docs/claims.json` or a cited source
- [ ] The judged version is tagged `kiroween-submission`

## App
- [ ] https://keen.keen-operator.workers.dev loads in a private window on desktop Chrome and Android Chrome with no login
- [ ] `/api/health` returns `{ "ok": true }`
- [ ] Judge path works end to end in under 2 minutes: Replay, demo guardian in a second tab, Hang up now, the station reacts
- [ ] Replay is labelled "Replay: real engine, recorded call", and its model calls show up in telemetry
- [ ] The consent screen, PRIVACY.md and the honest limits are present

## Video
- [ ] Public on YouTube and under 3:00 (check the exported file's duration)
- [ ] Shows the app running on real devices, with burned-in captions
- [ ] No third-party music, trademarks, agency logos or emblems

## Devpost form
- [ ] Category: Resurrection
- [ ] Description, Kiro write-up (docs/KIRO.md), testing instructions, built-with tags, screenshots, video URL, repo URL and app URL
- [ ] Bonus fields completed only for bonuses that actually apply
- [ ] Blog post published during the submission period and says it was written for Kiroween 2026
- [ ] Social post begins exactly with `#KiroweenHackathon26`
- [ ] Status shows **Submitted**, not draft, and the confirmation email is saved
