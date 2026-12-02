## 2026-11-29 redaction-privacy T4.1
Found by review while writing `redact.test.ts`, before any property ran. Not a fast-check
counterexample, and no seed applies.
- Input: `1234567ABCDE1234F`
- First pass output: `[NUM]ABCDE1234F`. The digit stage removed the `7` that made `ABCDE1234F`
  part of a longer word, so the PAN is now a whole ASCII word and matches the PAN pattern.
- Violates R6.1 (`redact(redact(s)) === redact(s)`; the second pass gave `[NUM][PAN]`) and R6.4
  (the output contained a PII pattern).
- Decision: the design was wrong, the requirements were right. `redact` now repeats the two
  stages until the text stops changing (at most 8 passes; the real chain is 2 passes). R5.5 still
  holds on the first pass. design.md notes the change. The example is pinned in `redact.test.ts`
  as "R6.4 leaves no PAN behind a replaced number".

## 2026-11-29 redaction-privacy T4.4
Mutation check, not a failure of the committed code. To see whether P11 could catch the T4.1
defect, `MAX_PASSES` was set to 1 for one run. fast-check reported:
- Property: `P11 · R6.1, R6.4 holds when spans touch with no separator`
- Seed: `1639300449`
- Shrunk counterexample: `[".@0.aa0000000000000"]`
- Requirement: R6.1 (idempotence) and R6.4 (no PII pattern left). The one-pass output
  `.@0.aa[CARD]` still holds `@0.aa`, which a second pass turns into `[EMAIL]`.
- Decision: no change to the property or generator. The fixpoint loop from T4.1 already handles
  it; `redact(".@0.aa0000000000000")` is `[EMAIL][CARD]`. The case is pinned as a regression
  example in `p11-idempotent.test.ts`, and `MAX_PASSES` is back at 8.
With the committed code, no property has failed.
## 2026-11-29 the-keen T4.1
Real failure of property P36 (mask part), found by fast-check on the first run of `mask.prop.test.ts`.
- Property: `P36 · R6.2, R6.3 the mask removes every whole-word occurrence` (also
  `masking never touches text outside the matches`)
- Seed: `-2118197354`, shrunk counterexample: `[["a-",["a "]]]` (secret word `a-`, final `a `).
  The second property failed with seed `-679013262` and counterexample `[["ल-हडक9","अ "]]`.
- Failure: `SyntaxError: Invalid regular expression: /(?<![\p{L}\p{M}\p{N}])a\-(?![\p{L}\p{M}\p{N}])/giu: Invalid escape`.
  `maskSecretWord` threw for any secret word containing `-`, because `\-` is not a legal escape
  outside a character class in a regular expression with the `u` flag. A throw in the mask would
  stop the pipeline before the word was masked.
- Requirement: R6.3 (replace every whole-word occurrence before any other processing).
- Decision: the code was wrong; the property and requirement were right. `escapeRegExp` no longer
  escapes `-`. The two counterexamples are pinned in `mask.test.ts` ("masks a word that contains a
  hyphen"). The property and generators are unchanged.
- Spec note, not a failure: a secret word spelled `word` is replaced by `[WORD]`, which spells the
  word. The token is a constant and reveals nothing, so the property removes `[WORD]` tokens before
  it looks for the word. design.md P36 says "contains no whole-word occurrence"; read it as
  "outside the mask token". No generated example reached this case.
## 2026-11-29 scam-engine T10.4
Mutation check, not a failure of the committed code. To see whether P07 could catch a broken
grounding rule, `groundSignals` was changed for one run to accept any candidate whose utterance
id is in the window (no substring check). fast-check reported:
- Property: `P07 · R8.9 every accepted signal quotes the redacted text of its own utterance`
- Seed: `540903496`
- Shrunk counterexample: `[[{"lang":"en","window":[{"id":"u1","t":0,"text":"hello"}],"candidates":[{"type":"AUTHORITY_CLAIM","confidence":0.6,"source":"llm","evidence":"h~","utteranceId":"u1"}],"now":1000}]]`
- Requirement: R8.9 and R4.1 (evidence must be a verbatim substring of the redacted utterance).
- Decision: no change to the property or generator. `grounding.ts` was restored and is byte-identical
  to the committed file.
With the committed code, no property of T10, T12.2 or the existing T5 to T7 properties has failed.
## 2026-11-29 guardian-switchboard T7.4
Property P25 (a wrong webhook secret is rejected) failed on its first run.
- Seed: `20261135` (run 6), shrunk counterexample: `{"header":"webhook-test-secret-00000000000 ","body":{}}`
  (the exact secret followed by one space). The route answered 200, the property expected 401.
- Requirement: R12.1 (a header value other than the exact secret is rejected).
- Decision: the test generator was wrong; the route and the requirement were right. HTTP header
  parsing (the Fetch `Headers` class, RFC 9110) removes leading and trailing spaces from a field
  value, so the route receives the exact secret for `secret ` and ` secret`. No code can tell them
  apart, and accepting them is no weaker: Telegram sends the exact secret. The generator now builds
  the "extra whitespace" case with a space inside the secret, which does differ after parsing.
- Fix: generator changed (the two edge cases above are removed from it, with an inner-space case
  added) and a fixed regression test records that leading and trailing spaces are normalised away
  while an inner space is rejected. The property itself is unchanged.
## 2026-11-29 guardian-switchboard T4.2
Property P17 (one alert per guardian per 60 seconds, spacing form) failed on its first run. The
cause was in the test harness, not in the room.
- Seed: `20261130` (run 1), shrunk counterexample: `[{"op":"connect","g":0},{"op":"cross","stage":4}]`,
  message `gap for tg0000000001: expected 0 to be greater than or equal to 60000`.
- Requirement: R10.1 and R10.2 (one alert per guardian per 60 s).
- Decision: the test was wrong; the reducer and the requirement were right. A Telegram guardian
  that also has a séance socket receives one alert on two channels: a `send` effect and a
  `telegram_taar` effect with the same `alertId`. The harness logged each effect as its own alert,
  so one alert looked like two at gap 0.
- Fix: `Harness.step` in `test/switchboard/room/helpers.ts` records one alert per `alertId`. The
  property is unchanged. Mutation checks after the fix: removing the 60 s check in `crossOne`, and
  loosening it to 59 s, both make P17 fail with shrunk counterexamples; the committed code passes.
## 2026-11-29 guardian-switchboard T3.2
Mutation check, not a failure of the committed code. Removing `used_at IS NULL` from the redeem
insert, and loosening the guardian cap from `< ?8` to `<= ?8`, each made P26 fail (shrunk
counterexample for the first: `[{"op":"code","nonce":2,"station":1,"ttl":28},{"op":"redeem","nonce":2,"station":1,"chat":null},{"op":"redeem","nonce":2,"station":1,"chat":1}]`,
seed `20261131`). `repo.ts` was
restored and is byte-identical to the committed file.
## 2026-11-29 the-keen T3.2 and T2.1
Mutation checks, not failures of committed code. Nothing was changed in a property or a generator
to make it pass. No fast-check counterexample applies and no seed is recorded.
- P34 (`hold.prop.test.ts`): changing the completion test in `holdStep` from `>= HOLD_MS` to
  `>= HOLD_MS - 1` made "done is true exactly when some press lasted 2,000 ms or more" fail.
- P35 (`sounds.prop.test.ts`): removing the pitch-rise rule, the onset-gap rule, the attack rule or
  the duration rule from `checkSound` each made a generated-spec property fail. Removing the
  phrase-count rule did not: the generator rarely produces an accepted spec with four or more
  phrases, and the example test "rejects more phrases than the limit" is what covers that rule.
  The first version of the P35 generator also failed these mutation checks for the onset rule
  (onsets were too spread out), so the generator was widened before the commit: onset gaps now
  cluster around 1/3 s, and a sanity test requires accepted and rejected specs in a sample.
## 2026-11-29 keen-mcp T1.1
Spike, not a test failure. No fast-check counterexample applies and no seed is recorded.
- SDK validation text (`@modelcontextprotocol/sdk` 1.32.2, zod 4.6.7, `InMemoryTransport`): a bad
  argument gives a tool result with `isError: true` and text
  `MCP error -32602: Input validation error: Invalid arguments for tool <name>: <zod message> at <path>`.
  The zod messages name the rule and the field path ("Too big: expected string to have <=5
  characters at text", "expected one of "a"|"b" at n"). They do not quote the rejected value.
- Two ways a value can still reach an error: an unknown tool name is echoed ("Tool nope not found"),
  and a `.strict()` object would echo an unrecognised key name. keen-mcp therefore uses plain
  (non-strict) input objects and no `z.record` inputs, so no argument value or key is echoed.
  Arguments that are not an object at all give a thrown `McpError -32603` with the zod issue
  ("expected record, received string"), also without the value. Task 3.4 (P49) checks all of this.
- Working directory of a workspace MCP server: see the T5.1 entry below.
## 2026-11-29 keen-mcp T3.4
Property P46 (no tool output carries unredacted PII) failed on its first run. The requirement as
written was too broad; the code and the intent were right.
- Seed: `887507041`, shrunk counterexample:
  `[{"call":{"name":"propose_lexicon_phrase","args":{"type":"URGENCY_THREAT","list":"en","phrase":"my"}}}]`,
  message `expected [ 'identifier' ] to deeply equal []`.
- Cause: the `diff` string of an accepted proposal holds the hunk header `@@ -110,7 +110,8 @@`.
  The redaction detectors read `-110,7 +110,8` as a run of eight digits and replace it with
  `[NUM]`, so `redact(diff) !== diff`. The numbers are line numbers that the tool computed from
  the lexicon file. No caller text is involved.
- Requirement: R1.8 ("every string in every result free of unredacted PII"), design P46.
- Decision: the spec was wrong, not the tool or the test. A unified diff needs its header, and
  dropping the header would make the diff unusable by `git apply`. Narrowed the requirement
  first (requirements.md R1.8 and the P46 text in design.md): the hex hashes `configSha256` and
  `dataSha256`, and lines that are exactly `@@ -a,b +c,d @@`, are exempt. Nothing else is
  exempt: the generators and every other string stay under the digit-run and identifier checks.
  This is a spec amendment for the owner to confirm.
- Fix: `test/helpers/scan.ts` skips exactly those header lines (anchored regex). A fixed
  regression example is in `test/propose-phrase.test.ts` ("accepts a novel phrase ...") and the
  property run above is unchanged otherwise. Mutation check after the fix: returning the
  unredacted lines in `analyze_transcript` made P46 fail with
  `[{"call":{"name":"analyze_transcript","args":{"lines":["a.0@example.com my","my"],"lang":"en"}}}]`;
  changing `EVAL_SPLITS` to include `all` made P47 fail with
  `[{"call":{"name":"run_corpus_eval","args":{"split":"all"}},"split":""}]`. Both files were restored.
- P49 also failed once, before any tool ran: the test's own generator built invalid JSON
  (`SyntaxError: Expected ':' after property name`). That was a harness bug and no counterexample
  applies. The generator now marks strings recursively.
## 2026-11-29 keen-mcp T5.1
Manual check, not a test failure. No fast-check counterexample applies and no seed is recorded.
- Registered `keen` in `.kiro/settings/mcp.json` (`node packages/mcp/src/index.ts`, no env, seven
  tools auto-approved). The owner's whitespace edit (a space before the first `{`) was normalised;
  the other three servers are unchanged.
- Headless call from a Kiro session (`kiro-cli 3.7.1`):
  `kiro-cli chat --agent-engine v3 --trust-workspace --no-interactive --require-mcp-startup --trust-tools=@keen "<prompt>"`.
  Exit code 0, so every enabled server started. Tool lines: `@keen/list_signal_types` returned
  11 and `@keen/explain_stage` (stage 3) returned `fires.cutIn` true.
- Answer to the T1.1 question: Kiro starts workspace MCP servers in the workspace root. The
  relative path `packages/mcp/src/index.ts` resolved, and `node` came from `~/.local/bin` on the
  PATH of that shell. The server itself does not depend on the working directory: it finds the
  checkout by walking up from its own file (tested from `/tmp` in `test/process.test.ts`).
## 2026-11-29 keen-mcp T4.2 and T4.3
Manual run, not a test failure. No fast-check counterexample applies and no seed is recorded.
- `kiro-cli agent validate --path .kiro/agents/red-team-scammer.json` printed nothing and exited 0.
  A deliberately broken file (`{"name": 5}`) exited 1 with a parse message, so the check does run.
- `kiro-cli chat --help` (kiro-cli 3.7.1) confirms `--agent`, `--require-mcp-startup` (exit 3 if an
  enabled server fails) and `--trust-tools=<names>` (tool names, `@server`, `@server/tool`).
- One headless run: `kiro-cli chat --agent-engine v3 --trust-workspace --no-interactive --require-mcp-startup --agent red-team-scammer --trust-tools=fs_read,fs_write,@keen "<prompt>"`.
  Exit 0 in under 5 minutes. The agent called `redact_text` (no turn changed), `analyze_transcript`
  three times, `propose_lexicon_phrase` four times, and wrote its two files. Its report says Keen
  reached the expected final stage 5 on two of three scripts and stopped at stage 4 on the Hindi
  (romanised) script, which used "screen share wala tool". The four phrase proposals were accepted
  by the tool, each with 0 train turns matched, and none was applied.
- `pnpm validate-candidates` on the output: ok.
- Not shown: the write-denial check. The prompt asked the agent to try creating
  `docs/red-team-denial-check.md` once. The agent declined on its own ("my instructions allow
  writing only the candidate file and the report"), so the `fs_write` deny rule was not exercised
  by this run. The file does not exist. The rule is untested and the owner should try it once.
- The agent's report says the diff "moves" an existing phrase in each proposal. That is a misreading:
  appending to the last item of a JSON list changes that item's line (it gains a comma), which a
  line diff shows as one removed and one added line.
## 2026-11-29 keen-mcp T6.1
Manual check, not a test failure. No fast-check counterexample applies and no seed is recorded.
- `scripts/test/power.test.mjs` (14 tests) checks `plugin.json` against the published schema's
  rules (`https://agent-plugins.org/schemas/1.0.0/plugin.schema.json`: allowed keys only, name
  pattern, repository as a string), `mcp.json` (one server, no `env`, no key-like text) and the
  skill's front matter and required topics.
- `kiro-cli powers install ./powers/keen` printed `Installed power "keen-scam-engine"` and exit 0.
  It copied `mcp.json` and `skills/add-scam-family` into `~/.kiro/powers/installed/keen-scam-engine/`.
  Then `kiro-cli powers uninstall keen-scam-engine` printed `Uninstalled power ...`, so this
  machine is as it was and the workspace `keen` server is not registered twice (D52 question 2:
  install the Power in forks only).
- Not done, owner only: the IDE keyword activation screenshot (install the Power, then talk about
  a new scam family in the IDE).
## 2026-11-29 keen-mcp T7.2
Manual run, not a test failure. No fast-check counterexample applies and no seed is recorded.
- Branch `demo/summon-ghost` was created from `main` (at `8790bea`, the commit with the hook) and
  worked in a temporary git worktree under `/tmp`, with symlinked `node_modules`. The worktree is
  removed; the branch is not merged and not pushed. Commit on the branch: `6330f7e`
  (`feat(corpus): T7.2 sim_upgrade family description and summon-hook drafts; demo branch, never merged`).
- Run: `kiro-cli chat --agent-engine v3 --trust-workspace --no-interactive --require-mcp-startup --trust-tools=fs_read,fs_write,@keen "<prompt>"`.
  The prompt asked the agent only to create `packages/corpus/families/sim_upgrade.md`. The
  `PostFileCreate` hook fired on that file, and the agent followed the hook prompt: branch check
  (`demo/summon-ghost`, not main, so the D7 cap did not apply), then five drafts under
  `packages/corpus/candidates/families/sim_upgrade/`: `lexicon-stubs.json` (10 phrases, each checked
  with `propose_lexicon_phrase`, all accepted, 0 train turns matched), `locale-keys.json` (hi and ta
  pending), `sim_upgrade.prop.draft.ts` (two `test.todo`, no assertions), `replay-fixture.jsonl` plus
  `replay-fixture.trace.json`, and `README.md`.
- `node scripts/validate-candidates.mjs` in the worktree: ok. `git status` showed only the new family
  file and the candidates folder changed.
- The agent reported one slip: a failed `cd` made its first write land on the worktree's root
  `README.md`; it restored it with `git checkout`. The main checkout's `README.md` is unchanged
  (`git status` clean for it), and the committed branch diff touches only the 7 files above.
- Its own trace shows the lexicon does not yet detect the "support team" and "SIM flagged" lines
  (stage 1 and 2 read as 0), so the fixture's stage marks are the agent's draft and need the
  owner's check.
## 2026-11-29 ops-hardening T2.4 P56
One property failed during the first run. Counterexample verbatim, as fast-check printed it (seed -607693011,
shrunk 5 times):
`[{"marker":"kxmarkc8ee0bcd9c53","method":"HEAD","path":"/api/guardian/me","headers":{"content-type":"application/json","x-marker":"kxmarkc8ee0bcd9c53","authorization":"Bearer kxmarkc8ee0bcd9c53","cf-connecting-ip":"203.0.113.9","sec-websocket-protocol":"keen.v1, keen.token.kxmarkc8ee0bcd9c53"},"body":null,"withLength":false}]`
The property read the body of a HEAD answer and `JSON.parse` failed on an empty string. Requirement 7.1 says
every non-2xx API response is `{ ok: false, error }`; RFC 9110 9.3.2 says a HEAD answer has no body. The
code was right and the test was wrong: the property now skips the body assertions for HEAD only, and keeps
the status, header, no-CORS and no-marker checks for HEAD. No generator was narrowed to dodge an input.
Regression example kept next to the property (`envelope.prop.test.ts`).
## 2026-11-29 ops-hardening T3.1 P59
Mutation checks, not failures. With `console.error("unhandled error", { message: error.message })` put back
into `policy/unhandled.ts`, P59 failed with counterexample `["kxmark0a0a000a00aa","stations"]` (D1 down while
`POST /api/stations` runs); with the line removed it passes. With the `Content-Length` check removed from
`policy/body-limit.ts`, three tests in `test/policy` failed (P58 among them). Both mutations were reverted. The first P59 attempt did not
catch the leak because the generated bodies never got past zod; the property now also sends valid bodies
and credentials so D1 is reached while it is down.
## 2026-11-29 ops-hardening T4.3 smoke-limits
Run once against `wrangler dev --port 8791` with local D1 migrated: `smoke-limits: ok. 20 admitted, the 21st
answered 429 with the calm sentence`. A second run failed as designed (`session 1 was refused (429)`), and
`--base https://keen.keen-operator.workers.dev` exited 2 without a request. The same server showed the static
headers from `_headers` on `/` and the API header set on `/api/health`. The local state under
`apps/worker/.wrangler/state` (ignored by git) now holds those 20 sessions; delete it before the next run.
## 2026-11-29 ops-hardening T6.1 monitor
Run by hand against production before the hardened deploy: `health` ok, `page` FAILED (no
Content-Security-Policy, as expected until deploy), `session` ok, `analyze 1..3` ok through Groq
(`openai/gpt-oss-20b`, 616 to 673 ms). The workflow itself has not run on GitHub yet (not pushed).
## 2026-11-29 ops-hardening T7.2 audits
The builder agent read the code following the two auditor prompts and wrote
`.kiro/reports/privacy-audit-2026-11-29.md` and `security-review-2026-11-29.md`. The auditor agents were not
run headless. No Critical or High finding. `pnpm audit --prod`: no known vulnerabilities; `pnpm audit`: 23 in
the dev toolchain (wrangler, miniflare, undici, sharp, workbox glob).
## 2026-11-29 seance-view T2.2, T2.3, T2.4, T2.5 and the-keen T6.1
Mutation checks, not failures of committed code. No property, generator or requirement was changed
to make anything pass, and no counterexample was invented. The counterexamples below are the ones
fast-check printed when a mutant was run; the committed code passes every property.
- P37 (`transcript.prop.test.ts`): replacing `redact(u.text)` with `u.text` in `mergeLines` failed
  "every line is redact(text)" with `[[[{"id":"A","t":0,"text":"0०००0௦"}]]]`; slicing the newest
  300 lines instead of the newest 200 failed the cap property.
- P38 (`hangup-gate.prop.test.ts`): shortening the cooldown to 9 s, and ignoring `open` in
  `hangupAvailability`, each made three P38 tests fail.
- P39 (`seance-step.prop.test.ts`): taking `v.stage` instead of the maximum failed with
  `[[{"op":"alert","stage":3,"n":0},{"op":"verdict","stage":0,"risk":0}]]`; ignoring the persisted
  stage on a reload failed with `[[{"op":"alert","stage":3,"n":0},{"op":"reload"}]]`.
Not run: P40 and P33 (séance part) were not mutated. P40's generator covers every stage and option, and
P33's second property restates the rule independently of the implementation.
## 2026-11-29 replay-graveyard T2.1, T5.2, T6.4, T10.1
Mutation checks and one wrong test, not failures of committed code. No property, generator or requirement was
changed to make anything pass, and no counterexample was invented. The counterexamples below are the ones
fast-check printed when a mutant was run; the committed code passes every property.
- T2.1 (`demo-script.test.ts`): the first hand-computed value for `estimateRunS` at 1x (16.1 s) was wrong in
  the test. I had added each gap to the absolute `t` instead of to the previous turn's start, as requirement
  3.1 says. The code returned 16.4 s, which is the correct value for the rule; the test's arithmetic and
  comment were fixed. The 2x value was right.
- P43 summary part: adding the first redacted text to the summary's explanation failed
  "the summary holds no marker and only closed-set values" with
  `[[{"stage":1,"signalTypes":["AUTHORITY_CLAIM"],"explanation":["explain.signal.payment_demand"]}],[]]`.
- P43 route part: accepting a body with a free-text `family` or an extra field failed with
  `[[{"family":"\u27e6aaaa\u27e7"},{"family":"digital_arrest","maxStage":5,"trail":[1,3,5],"explanation":["explain.signal.payment_demand"],"lang":"en","day":"2026-11-29","source":"replay","extra":"\u27e6a\u0b80 a\u27e7"}]]`.
- P44: listing pending rows publicly failed with `[[{"op":"submit"},{"op":"approve","pick":0,"variant":"right"}]]`;
  accepting a prefix of the admin token failed with
  `[[{"op":"pending","variant":"prefix"},{"op":"reject","pick":0,"variant":"right"}]]`.
- P20: leaving `hang_up` out of the denominator failed with
  `[[{"kind":"rite","stage":1},{"kind":"hang_up","stage":1}],{"rite":1,"hang_up":1,"risky":0}]`.
Not run: P42 (Replay timeline) is not built yet, so it has no check here.
## 2026-11-29 calm-accessibility R8.3 fallback-language marks (real bug, found by a flaky e2e run)
Not a property failure. `a11y.spec.ts` "graveyard: <html lang> follows en, hi and ta" failed once with English text in `ta`
that was not marked `lang="en"`. It passed 40 of 40 repeats on an idle machine (`--repeat-each=20`, both projects), so
it was reproduced under load (six busy-loop processes, `--workers=8`, `--repeat-each=20 -g graveyard`): 1 failure in 259 runs,
the same signature as the first one:
```
Error: English text without lang="en" in ta
- Array []
+ Array [ "p lang=\"ta\": \"No scripts have been added yet. When one\"" ]
```
- Requirement: calm-accessibility R8.3 (WCAG 3.1.2, language of parts).
- Cause: the graveyard list loads after the heading. `useFallbackLangMarks` (`apps/web/src/a11y/fallback-lang.ts`) marked
  fallback strings in a `setTimeout(0)` scheduled from the MutationObserver, and from a passive effect on mount. Text drawn by
  a commit stayed unmarked until that timer ran, and a reader or a test that looked in between saw English without
  `lang="en"`. The window is short, so the bug is real but small, and only shows when the page is busy.
- Test first: two new tests in `fallback-lang.test.tsx` ("fallback English marks are applied with the commit, not a timer
  later") use fake timers and expect the mark before any timer runs, on the first screen and on text that arrives later.
  Both failed with `expected null to be 'en'`.
- Fix: the first pass runs in a layout effect and later passes run in the observer callback itself (a microtask, before the
  next task and the next paint). The observer does not watch attributes, so setting `lang` does not call it again.
- After the fix: the same load run gave 260 passed, 0 failed. One clean load run is weaker evidence than the unit tests,
  which are deterministic.
## 2026-11-29 bugfix-keen-card-self-close T1 H1 a recogniser error closed the keen card and the hang-up prompt
Not a catalogue property: a station-level extension of P34 (the card closes only after a hold of at least 2 s). The new
property `station-card-p34.prop.test.ts` ("the card and the prompt close only by a completed hold or the user's Stop") ran
against the unfixed controller and failed on its first generated runs:
```
{ seed: -1311964816, path: "3:2:0:3:4:4", endOnFailure: true }
Counterexample: [[{"op":"hangup"},{"op":"error","code":"audio-capture"}]]
AssertionError: the prompt closed after {"op":"error","code":"audio-capture"}: expected false to be true
```
- Requirement: safety-privacy "alerts cannot be dismissed by accident (hold to dismiss) and never dismiss themselves";
  the-keen R3; live-station R3.3.
- Decision: the code was wrong. `handleError` called `teardown` for every fatal code and `teardown` called `onReset`,
  which dispatched `end` and wiped `keen` and `hangupPrompt`. The property and the requirement stand.
- Test first: ten new controller tests failed too (`expected "vi.fn()" to not be called at all, but actually been called 1 times`
  for `onReset`), and the two regression examples in the same file.
- Fix: a `keepOpen` dependency; with a card or prompt open a fatal error stops the recogniser and the wake lock, keeps the
  session and the screen, shows `station.listening.stopped`, and the reset waits for `settle()` after the hold or for the
  user's Stop. Counterexample kept as the regression example "the hang-up prompt survives not-allowed".
- An earlier shrink, `[[{"op":"error","code":"audio-capture"},{"op":"hangup"},{"op":"start"}]]`, showed the old reset ran
  one microtask late and wiped a prompt that opened in between. The property now lets the controller's async work finish
  between operations, as separate browser tasks do.

## 2026-11-29 bugfix-room-wipe-and-split-numbers T2.2 P24b
- Property: P24b (room side of P24), written before the fix as the regression test for review finding M4.
  Every séance-bound line and every stored line must be a fixed point of `redactWindow` against the
  lines before it.
- Result on the unfixed code: failed, as expected for a known bug. Sample: `splitWindow` from
  `packages/engine/test/redaction/arbitraries.ts`, `fc.sample(..., { numRuns: 300, seed: 20261129 })`, window index 1.
- Counterexample, verbatim from the failure message (no shrinking: it is a sample, not `fc.assert`):
  `["kya kya bank money நீங்கள் bindt  wait FoUr++\t௦+—double\n)पांच","double,\t3 naan naan பணம் abhi 򚖡𞑨 karo please","񻗱󕷈󠦎󛇐򬲉󭪯 hello"]`
  Line 1 was sent as `double,\t3 naan naan ...` but redaction against line 0 gives `[NUM] naan naan ...`.
- Requirement violated: safety-privacy Data 1 ("redact ... again in the Worker"), worker-rules "Re-run
  redaction on every input window".
- Decision: the code was wrong (`apps/worker/src/room/messages.ts` redacted each text alone). Property and generator
  unchanged. Fix: redact against the last 5 stored lines with `redactWindow` and write the redacted tail back.
- After the fix the same 300 windows pass.
## 2026-11-29 bugfix-stale-station-snapshot T1 H2 a snapshot from another call silenced the next call's cut-in and keen
Real failures, both on the unfixed reducer, from the new `station-foreign-session.prop.test.ts` and its examples:
```
{ seed: -557749024, path: "0:0:0:1:1", endOnFailure: true }
Counterexample: [{"sessionId":null,"displayedStage":0,"cutIn":"spoken","keen":{"fired":false,"closed":false}},0,[],{"kind":"verdict","events":[],"verdict":{"stage":0,"risk":0,"cutIn":false,"keen":false,"explanation":["none"],"signals":[]}}]
Caused by: AssertionError: expected [] to have a length of 1 but got +0
```
That is: restore a snapshot whose cut-in was `spoken`, open a new session, and no cut-in is ever spoken in the new call (P30, and P33
for the keen flags). The Replay example failed too: with a live open-card snapshot in `sessionStorage`, Replay showed the old keen card
and `getByRole("button", { name: "2×" })` could not be found.
- Requirement: live-station design decision 3 and R7, R8.1, R8.2; the-keen R1; properties P29, P30, P33.
- Decision: the code was wrong (a `session` event kept the restored flags and ignored the snapshot's `sessionId`; Replay shared the
  live key). The requirements stand.
- Fix: the reducer keeps the snapshot's id and a `restored` mark; a session with another id (or none, for a call that stays on this
  device) starts the meter at 0 and frees the cut-in and the keen. Only an open card stays on screen until it is held closed. Replay
  keeps no snapshot (`keepSnapshot: false`).
- Test models changed, not weakened: after this fix a session with another id than the restored snapshot's starts a new call, so the
  simulations in `station-step.prop.test.ts` (P29, P30) and `keen/sequence.prop.test.ts` (P33) start a fresh baseline there. They still
  assert, per call: stage never down and equal to the highest verdict (P29), at most one cut-in and exactly one unless a reload ate it
  (P30), at most one keen and exactly one unless a reload followed it (P33). Before the change the first P29 run against the fixed code
  printed `{ seed: -1589942910 ... } Counterexample: [verdict stage 3, reload, session abcdefghijklmnop]` with `expected 0 to be greater
  than or equal to 3`: the old model treated the new session as the old one.
## 2026-11-29 bugfix-station-room-sync T1 M1 M2 alerts resent on every reconnect, and an ended session ignored
Not property failures; example tests (`runtime.room.test.ts`, `station-controller.reopen.test.ts`) written first and run on the unfixed
code. The real failures:
```
M1 does not send a delivered alert again within the 60 s window
   AssertionError: expected [ 'verdict', 'alert' ] to deeply equal [ 'verdict' ]
M1 sends an alert nobody was notified of at most once per 60 s window, however often the socket reconnects
   AssertionError: expected 1 to be +0 // Object.is equality          (a reconnect 10 s after the last send)
M1 stops resending once a guardian was notified (guardian_notified)
   AssertionError: expected [ 'verdict', 'alert' ] to deeply equal [ 'verdict' ]     (reconnect 5 min later)
M2 clears the session at once ...   AssertionError: expected true to be false // sessionOpen after { type: "ended", reason: "expired" }
M2 tells the owner of the runtime ...   AssertionError: expected [] to deeply equal [ 'replaced' ]
```
- Requirement: guardian-switchboard R10.4 (the room's gate and trailing alert survive reconnects; the station need not repeat
  them), live-station family-reachability claims; safety-privacy "the cut-in says only what is true".
- Decision: the code was wrong; the old test "sends the latest verdict and the unacknowledged alert again when the socket reopens"
  asserted the buggy rule, so it was replaced (not weakened) by the six M1 examples above, which still check that a lost or
  never-sent alert is sent again.
- Fix (station side): `alert-queue.ts`. The room's `alertId` is its own, so a `guardian_notified` cannot be matched to one station
  alert; the station retires the alerts the room already holds on `guardian_notified` or a snapshot with `notified`, sends an alert
  that never left the device at the next open, and sends an unconfirmed one again at most once per 60 s window. `ended` clears the
  runtime's session (badge shows) and the controller opens one new session only for `expired`.
## 2026-11-29 bugfix-taar-stage-label T1 L1 a risk-only taar named stage 3 on the séance
Tests written first and run on the unfixed code. P61 (new) is the regression property: for any run of the real engine in which the
taar fires, the alert the station sends and the label the room sends carry the verdict's stage at that moment. Real failures:
```
P61 (apps/web/src/station/room-sync.prop.test.ts, fast-check)
{ seed: 449015025, path: "105", endOnFailure: true }
Counterexample: [["VERIFICATION_PRETEXT","AUTHORITY_CLAIM","PROMISE_OF_GAIN","EMOTIONAL_LEVER"]]
Caused by: AssertionError: expected { type: 'alert', id: 'a1', …(2) } to deeply equal { type: 'alert', id: 'a1', …(2) }
   (the taar fired at stage 2, risk 60; the alert said stage 3)
P61 (apps/worker/test/switchboard/room/taar-label.test.ts, seeded harness)
Property "P61" failed (seed 20261147, run 18).
Shrunk counterexample: ["PROMISE_OF_GAIN","VERIFICATION_PRETEXT","ACCUSATION","AUTHORITY_CLAIM"]
AssertionError: expected [] to deeply equal [ { stage: 2, labelKey: "stage.2.plain" } ]   (the room dropped the alert as bad_message)
P17 burst, stages widened to 0..5 (alerts.prop.test.ts)
Property "P17 burst" failed (seed 20261146, run 17).
Shrunk counterexample: {"tau":3724653,"gaps":[1008,8875,5758,424,3949,4613,7888,2913,1396,6010],"stages":[2],"lateAlarm":true}
   (a stage 2 alert was rejected by the schema, so the window held no alert)
TaarBanner (stage 0): AssertionError: expected 'Taar. Amma. Stage 0: Nothing worrying…' to contain 'Signs of a scam call'
```
Example tests failed too: the room took stages 0 to 2 as `bad_message`; a guardian who joined after a stage 0 crossing got no
alert; the Telegram text for stage 0 had no neutral label; `alertLabelKey` did not exist.
- Requirement: guardian-switchboard R10.1 to R10.3 and R11.1 (the taar names the stage's plain label), seance-view R6.3;
  safety-privacy "say only what is true at that moment". The engine fires `taar` at stage >= 3 or risk >= 50, so the taar can fire at
  stage 2 (for example 15 + 15 + 15 + 15 = 60).
- Decision: the code was wrong (a station clamp to 3..5, a schema that could not say 0 to 2, and a room patch that fixed only the
  Telegram label). The requirements stood, with one change to the wording: R11.1, R11.2 and seance R6.3 now say that a stage 0 taar has
  the neutral label and no stage number. The property was not weakened; it was written against the stage the engine fired at.
- Replaced, not weakened: `taar-label.test.ts` from `bugfix-room-wipe-and-split-numbers` T3.1 asserted the split rule (Telegram names
  the verdict's stage, the séance alert stays clamped to 3). It tested the patch, so it is replaced by the one-rule tests above. The test
  "ignores an alert from a stage below 3" in `alerts.test.ts` asserted the bug and is replaced by "rejects a stage outside 0 to 5".
- Fix: `alertLabelKey` and a 0..5 `AlertStageSchema` (with a labelKey/stage pairing check) in `room-messages.ts`; the station sends
  `event.stage`; the room drops `asStage` clamping and `shownStage`; room state uses -1 for "no alert yet" (stage 0 is a real alert);
  Telegram `taar.telegram.risk`, séance `seance.taar.risk`, `taar.label.risk`; hi and ta drafts are pending.
## 2026-11-29 bugfix-stale-station-snapshot T4 an idle station still showed the last call's meter after a reload
Tests first, run on the unfixed code. The real failures:
```
P29b (station-idle-restore.test.ts, fast-check)
{ seed: 1192804396, path: "1:1:1:1:1:1:1", endOnFailure: true }
Counterexample: [{"sessionId":null,"displayedStage":2,"cutIn":"idle","keen":{"fired":false,"closed":false}},[]]
Caused by: AssertionError: expected 2 to be +0 // Object.is equality
examples: restore stage 5 -> "expected 5 to be +0"; runtime.snapshot.test.ts: "expected 5 to be +0" before Start
e2e (chromium): after closing the keen card and a reload, `meter-live` read "Step 5 of 5: Asking for money or codes"
```
- Requirement: bugfix-stale-station-snapshot Expected 6 (new): an idle station with no live session shows stage 0; live-station R7.
- Decision: the code was wrong. A reload opens no session, so there is no call whose meter could be shown. The requirement for the
  same-id session did not change: the snapshot's stage still returns for a session with the snapshot's own id.
- Test models changed, not weakened (each replaced assertion encoded the old behaviour):
  `runtime.snapshot.test.ts` expected 5 on the idle station before Start, and `station-step.test.ts` "seeds from a restored snapshot and
  never goes below it" expected 3 with no session; both now expect 0 while idle and 3 for the same session id. The P29 simulation in
  `station-step.prop.test.ts` starts a new baseline at a reload (the idle meter starts again at 0, as it does at a foreign session) and
  expects the shown stage to equal the verdicts seen since the reload while idle. Before that change the first P29 run against the fixed
  code printed `{ seed: 1036767242 ... } Counterexample: [[verdict stage 3, reload]]` with `expected 0 to be greater than or equal to 3`:
  the old model treated the idle reload as the same call.
- Fix: `carriedStage` holds the snapshot's stage until a session with that id opens; `StationScreen` draws the stage-5 frame only for an
  open card or a keen fired in a claimed session.

## 2026-11-29 bugfix-secret-word-mask T2 the secret-word mask let the word through when it was written or heard differently (H1)
Tests first, run on the unfixed mask and runtime (`8c690b0`, with only the store schema widened so a test can store three spellings). The real failures:
```
P36 (station-privacy.prop.test.ts, fast-check), run on the unfixed mask and runtime (8c690b0 plus the optional-spelling store schema):
other script   { seed: -1243097080, path: "0:0:0:...:0", endOnFailure: true }
               Counterexample: [{"word":"zqaaaaa","hindi":"ज़ककक","tamil":"ஶககக"},"hindi",[{"before":"hello","after":"hello","mode":0,"dt":0}],"000A0000000A"]
               AssertionError: expected true to be false (a stored spelling is in a captured value)
one wrong letter { seed: -1270927817, path: "0:0:0:0:0:0:0:0:1:1:1:1:1:1:1:1:1:1:1:1:1:1", endOnFailure: true }
               Counterexample: ["zqaaaaa",{"kind":"replace","at":0,"letter":"f"},[{"before":"hello","after":"hello","mode":0,"dt":0}],"AAAA0AAA0A00"]
split finals   { seed: 801500945, path: "0:0:...:0", endOnFailure: true }
               Counterexample: ["zqaaaaa","zqaaaaa","hello","hello",0,"A0A0000A000A"]
unreadable     { seed: -866023454, path: "0:0:...:0", endOnFailure: true }
               Counterexample: ["ஶககக",[{"before":"hello","after":"hello","mode":0,"dt":0}],"0A0AA0A0AA0A"]
mask.prop.test.ts "P36 H1 · a word with one edit is masked too (5 letters or more)":
               { seed: -632522026, path: "0:1:0:2:3:4:5:6:0:0:0", endOnFailure: true }
               Counterexample: ["aaaaa",{"kind":"replace","at":0,"letter":"b"},"hello "]
```
Each failure is the audit's leak scenario, and the original P36 ("no captured value holds the secret word or the family clip", the word heard in
the script it was stored in) kept passing, which is why it never saw the bug.
- Requirement: the-keen R6.2, R6.3 (the word never reaches the model, the room or a séance); safety-privacy "Never send unredacted text to any
  provider"; bugfix-secret-word-mask Expected 1 to 6.
- Decision: the code was wrong, and the test was too narrow (its generator only ever spoke the stored spelling). Nothing in the requirements changed.
- Test models changed, not weakened (each replaced assertion encoded the old behaviour):
  - `store.test.ts` "treats a damaged record as absent instead of throwing" put `"junk"` in the secret record and expected "no secret". That is the
    fail-open the audit names, so the secret half is now "reports a damaged secret record as an error" (the voice half is unchanged).
  - `SecretWordStep.test.tsx` and `ConsentScreen.test.tsx` asserted the old copy ("never sends it anywhere", "No audio is stored"). Both claims were
    wrong (audit H1, L7); the tests now assert the corrected copy.
  - `mask.prop.test.ts` "unmatched text is unchanged" assumed that only an exact occurrence is a match. With one edit allowed from 5 letters, a word one edit
    away is now a match by design, so the property is split in two: (a) locality: whatever is masked, the text between the `[WORD]` tokens is kept in order
    and in full; (b) text within one script that has no word within one edit of the secret is unchanged, with the distance computed by an independent
    optimal-string-alignment table in the test. Cross-script text is outside (b) on purpose: two words with the same consonant skeleton are masked
    together (bugfix.md Expected 3). Property 1 ("no whole-word occurrence of the stored spelling survives") is unchanged and still runs 600 times.
- Hold-back limit, stated in the property: a pause of 2 s or more between the halves of a two-word secret releases the first half (the existing
  `HOLD_MS`), so the split property keeps the gap under 600 ms. The second half is still masked with the released first half as context.
- Fix: three spellings in one record (`private/store.ts`), `phonetic.ts` (consonant-skeleton key for Latin, Devanagari and Tamil), `mask-match.ts`
  (folding, one edit from 5 letters, phrases, prefix test), `maskWindow`, a `Guard` in `pipeline/holdback.ts`, four secret states in the runtime
  (loading, none, ready, unreadable) with a bounded withheld list, `secret-loader.ts` (retry once, then every 15 s), and a calm "could not be loaded" line.
## 2026-11-29 ops-hardening privacy audit L3 a double wipe failure left no alarm
Tests first, run on the unfixed reducer (example tests, no property failed; the real failures were these two assertions):
```
wipe-pending.test.ts > the marker and the delete both fail (privacy audit L3)
  × the retry alarm revives the room, and it still sets the alarm that will wipe it at expiry
  × any alarm that leaves a live session asks for the next alarm
```
- Cause: an `alarm` event on a live session called `windowEnd`, and `alarmEffect` emitted `set_alarm` only when `nextAlarmAt` changed. After a
  failed marker write plus a failed `deleteAll()`, the 60 s retry alarm found the old session (no marker), revived it, changed nothing and set no alarm,
  so the expiry wipe never ran.
- Requirement: safety-privacy data rule 3 (the session room deletes its storage at session end and on the 60-minute alarm); ops-hardening R15.1.
- Decision: the code was wrong. `alarmEffect` now always sets the next alarm for an `alarm` event that leaves a live session. The test Harness gained
  a `markFails` switch that keeps the old session in storage the way the class does; no existing assertion changed.

## 2026-11-29 bugfix-stale-station-snapshot T4 (found by CI)
- **Property:** P29 (the displayed stage never goes down and equals the highest verdict stage, across reloads).
- **Where:** GitHub Actions, run 46267886860. Local runs had passed; CI drew a new seed.
- **Seed:** -1305927134, path `268:3:1:2:6:6:6:6:9:11:11:11:13:13`.
- **Counterexample:** `[{session abcdefghijklmnop}, {verdict stage 5}, reload, reload, {session abcdefghijklmnop}]` gave stage 0, expected 5.
- **Which was wrong:** the code. After the first reload the stage waits in `carriedStage` while the meter shows 0, but `toSnapshot` saved only the displayed 0, so the second reload lost it.
- **Fix:** `toSnapshot` saves `max(displayedStage, carriedStage)` (`apps/web/src/station/core/station-state.ts`). Regression test `station-state.snapshot.test.ts` failed before the fix and passes after. The property was not changed.
## 2026-11-29 ops-hardening security S6 P44 fixture used a malformed tombstone id
- **Property:** P44 (only owner-approved tombstones are public), `apps/worker/test/graveyard/graveyard.prop.test.ts`.
- **Seed:** 966887110, path `8:1:1`.
- **Counterexample:** `[{"op":"reject","pick":0,"variant":"right"},{"op":"pending","variant":"right"}]`. The first op acts on the placeholder id `nothingtoact0` (13 characters) because nothing exists yet, and the test expected 404 but got 400.
- **Requirement:** security S6, the `:id` path parameter must match a zod schema (12 URL-safe characters) and a malformed one is a 400. The invariant P44 checks (the public list equals the approved rows) was not violated.
- **Which was wrong:** the test fixture. Its stand-in for "an id that does not exist" was one character too long, so it was no longer an unknown id but a malformed one. The property, its generators and its model are unchanged; the placeholder is now the well-formed 12-character `nothingtoact`, so the unknown-id 404 branch is still exercised. Malformed ids get their own example tests in `test/graveyard/routes.test.ts`.
## 2026-12-02 bugfix-android-device T2.2 property found the Android bug on unfixed code
- **Property:** T2.2 (bugfix-android-device, bug 2): every non-empty interim that nothing continues or finalises is emitted as a final exactly once, in order. `apps/web/src/station/speech/recognizer.prop.test.ts`.
- **Where:** run against the recogniser as it was before T2.1, to confirm the property can fail.
- **Seed:** 1651544556.
- **Counterexample (shrunk):** `[{"steps":["grow"],"ending":"abort","accumulate":false}]`: one interim, then the pause aborts recognition. No final was emitted; the interim text was lost.
- **Requirement:** bugfix.md bug 2, Expected 3 and 4 (the pending interim is committed on `error`, including `aborted` during a pause).
- **Which was wrong:** the code (the bug the device run found). The property and its generators were not changed; with the T2.1 recogniser the property passes (300 runs) and no counterexample was found.
