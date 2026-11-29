# Bugfix: the secret-word mask fails when the word is written differently (H1)
Source: `.kiro/reports/privacy-audit-independent-2026-11-29.md`, finding H1. Related specs: `the-keen` (R5.3, R6.2, R6.3, decision
D34), `redaction-privacy`, `live-station`. Requirements touched: the-keen R6.2, R6.3; safety-privacy ("Never send unredacted text
to any provider"). Properties: P36 (extended), P32.
## Current behaviour
- `maskSecretWord` (`apps/web/src/private/mask.ts:13-31`) is an exact, whole-word, case-insensitive NFC match of the one stored
  spelling. Measured at `8c690b0` on a station with the word `neelam`: `"mera shabd नीलम है"` and `"neelaam"` come back unchanged;
  `"blue"` and `"mango please"` come back unchanged for the word `"blue mango"`.
- A Hindi or Tamil recogniser writes the word in its own script, a recogniser can misspell it by a letter, and a two-word word can
  arrive split across two finals. In each case the word reaches `/api/analyze` (Groq or Workers AI), the room transcript in Durable
  Object storage and every séance.
- The setup step stores one spelling (`apps/web/src/setup/secret-input.ts:8-12`, `SecretWordStep.tsx`).
- The mask runs per final (`apps/web/src/station/runtime.ts:250`) and the hold-back
  (`apps/web/src/station/pipeline/holdback.ts`) joins only numbers.
- A failed `getSecret()` sets the word to `null` (`useStationRuntime.ts:102`), a record that does not parse reads as "no secret"
  (`private/store.ts` `getSecret`), and a runtime that has not read the store yet masks nothing. All three fail open.
- The P36 property generates the spoken word in the script it was stored in, so it never reaches these cases.
## Expected behaviour
1. **Three spellings.** Setup stores up to three spellings in the one private IndexedDB record: as typed, "how it is written in
   Hindi" and "in Tamil" (the last two optional, each 1 to 32 characters). Every spelling is masked. A record with only the old
   single spelling still reads, unchanged (the new fields are optional), and is masked as before.
2. **Normalised matching, per spelling.** Unicode NFC, case-folding, combining marks stripped for Latin comparison, whole-word
   boundaries in any script, and one edit (insert, delete, replace or swap of adjacent letters) for each word of 5 letters or more.
   A multi-word spelling matches consecutive words with up to three separator characters between them, and the same words joined.
   Exact matching of spellings that contain punctuation (`a-`, `c++`) is unchanged.
3. **Cross-script match.** A word in Latin script and a word in Devanagari or Tamil match when a small fixed phonetic key table gives
   both the same key of at least two consonant classes (for example `neelam`, `नीलम`, `நீலம்`). The table is deterministic, has no
   dependency and covers common Indian words and names as they are romanised. Limits: it is a skeleton of consonants, so it can mask
   an unrelated word with the same skeleton (harmless) and can miss a word that is spoken very differently from how it is spelt.
   The family's own typed Hindi and Tamil spellings remain the reliable route.
4. **Words split across finals.** A final that ends with a proper prefix of a multi-word spelling is held back like a final that ends
   inside a number (same `holdback.ts` path, same 2 s limit, same chain limit). The held finals are masked together before release,
   so `["blue", "mango please"]` for `blue mango` is released as `["[WORD]", "please"]`. After a timer release, the next final is masked
   with the released tail as context.
5. **Fail closed.** The runtime releases no text to the network (analyze, room, transcript) while the secret has not loaded, and none
   while it could not be read. A read that fails is retried once. If the retry fails, the station says calmly that the secret word
   could not be loaded and keeps holding text; the on-device engine still warns and the family still gets a taar (alerts carry no
   caller text). The hook retries again about every 15 s, and held text is masked and released as soon as a read succeeds. A stored
   record that does not parse counts as unreadable, not as "no secret".
6. **Regression properties (P36, must fail on the unfixed code):** other-script spelling; one-letter misspelling; a word split across two
   finals; an unreadable store. Each asserts that no captured value (fetch bodies, WebSocket frames, storage writes, console) holds the
   word in any stored spelling, and that nothing is sent while the store is unreadable.
## Unchanged behaviour
- A word in exactly the stored spelling is masked as before, including words with inner punctuation, vowel signs, virama and any case;
  text without a match is returned byte for byte; the mask is idempotent; `[WORD]` is never matched again.
- A station with no secret (`has: false`, or `has: true` with no word) sends text as before. Replay still opens no private store.
- Digits split across finals are held and redacted as before (P32).
- The secret is read only for `has` at keen time, never spoken, never sent. Settings still reveal it only during a 2 s hold.
## Root cause
- `private/mask.ts:13-31`: one exact pattern; no folding, tolerance, key match or join.
- `station/runtime.ts:250`: masks each final alone, before the hold-back; `pipeline/holdback.ts` waits only for digit units.
- `setup/secret-input.ts`, `SecretWordStep.tsx`, `private/store.ts` (`SecretSchema`): one spelling.
- `station/useStationRuntime.ts:102` and `private/store.ts` `getSecret`: an error or a bad record becomes "no secret".
## Design notes
- `private/spellings.ts` returns the list to mask from a stored secret. `private/mask-match.ts` has the token matcher; `private/phonetic.ts`
  has the key table; `private/mask.ts` keeps `maskSecretWord(text, word)` and adds `maskWindow(texts, secret, from)` and `endsWithSecretPrefix`.
- The hold-back takes a `Guard` (`waits(text)`, `rewrite(texts, from)`). The default guard is digits only, so P32 tests are unchanged.
- The runtime's secret has four states: loading, none, ready (spellings) and unreadable. The default for a runtime built without a
  store is none, and the station hook passes loading until the store has answered.
- A final that arrives before the secret is known goes into a bounded withheld list (40 finals). The on-device engine steps on it
  (the text never leaves the device). When the secret becomes known the list is masked and released through the normal path.
