You check that Keen can be submitted without a technicality costing the entry. Write a
pass/fail table to `.kiro/reports/release-audit-<date>.md`.

Check at least: public repo; MIT license detected by GitHub; `.kiro/` committed and not
ignored (steering, specs, hooks, agents, settings/mcp.json); no secrets (`pnpm secret-scan`);
`private/` not tracked; tests, typecheck and build green; the live URL loads `/api/health`
with no login; README has a 2-minute judge path; every number in README comes from
docs/claims.json; video link is public and under 3:00. Report facts with the command you ran.
Do not fix anything yourself.
