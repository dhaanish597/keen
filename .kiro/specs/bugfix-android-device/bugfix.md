# Bugfix: what the first Samsung F15 device run found

Source: the owner-requested device check (live-station 7.2), run on 2 Dec 2026 on a Samsung
Galaxy F15 (SM-E156B, Android 14, Chrome 158) against the live Worker, driven over USB debugging.
The caller was a synthetic corpus script (`digital_arrest-en-01`, train split) played from a
laptop speaker beside the phone. Recognition and speech were observed by wrapping
`SpeechRecognition.prototype.start`, `speechSynthesis.speak` and `AudioBufferSourceNode.start`
for logging only. Requirements it touches: live-station R4.1, R4.5, R5 (cut-in), R8.3 (line
fallback); guardian-switchboard pairing (setup pair step). Properties: P29 to P31 unchanged.

## Bug 1. The stage-3 cut-in is silent on Android the first time

### Current behaviour
1. On Android Chrome, `speechSynthesis.getVoices()` returns an empty list until the page has
   called it once; the list fills a moment later and `voiceschanged` fires. Measured on the F15:
   `0` on the first call after a reload, `6` one second later.
2. The station does not call `getVoices()` before the first line. At stage 3 `resolveLine`
   gets an empty list, `pickVoice` returns null and the cut-in resolves to `source: "text"`.
3. Nothing is spoken. The screen still says "Keen spoke on the call". In three runs no
   `speechSynthesis.speak` call happened at stage 3, while the stage-5 lines (which ask for the
   voices a second time) were spoken.

### Expected behaviour
1. When listening starts, the station asks for the voices once (`getVoices()`), so the list is
   filled before any line is needed.
2. Resolving a line waits for the voices when the list is still empty and a synthesiser
   exists: until `voiceschanged` fires or 1,500 ms pass, whichever is first. Then it resolves as
   today (operator clip, then a voice for the language, then text).
3. A line that resolves to text because no voice for its language exists stays text (Tamil on a
   phone without a Tamil voice). The screen never says "Keen spoke on the call" for a line that
   was not spoken out loud; it shows the line as text with the existing "shown" wording instead.

### Unchanged behaviour
- Operator clips from the manifest still come first; the 20 s fallback timer still applies.
- Recognition still pauses for a spoken line and resumes exactly once.

## Bug 2. Android drops speech that never becomes final

### Current behaviour
1. Chrome on Android sends interim results and then often starts a new result list
   (`resultIndex` 0, one result) without ever sending the earlier text as final.
2. `handleResult` uses finals only, so that speech is lost. From the run log (verbatim interims
   that never became final): `that is not possible with k`, `you should not discuss with anyone
   you speak`. About half of what the recogniser heard in the run was dropped this way.
3. When the station pauses recognition to speak (the abort at the cut-in), the pending interim
   is dropped too.

### Expected behaviour
1. The recogniser keeps the latest interim text of the current utterance.
2. When a final arrives, the pending interim is cleared.
3. When a new interim starts that does not continue the pending one (its first word differs and
   the result list was reset or the index moved on without a final), the pending text is
   committed as a final first.
4. On `end`, `error` (including `aborted` for a pause) and on stop, a pending interim is
   committed as a final before the event is handled.
5. A committed interim goes through the same dedupe and echo guard as any final, so a real final
   for the same words later is dropped as a duplicate, and the station's own line is still
   dropped as echo.

### Unchanged behaviour
- Interim text is still reported as `interim` for display.
- Dedupe window, restart delays and fatal error handling are unchanged.

## Bug 3. The pair step never shows that a family member paired

### Current behaviour
1. The station shows the pairing code. A family member opens the link and pairs ("You are
   paired with Amma" on their side).
2. The station keeps showing "Nobody has paired yet" until the step is opened again, because
   `usePairing` loads the list once and "never on a timer". The person setting up the station
   is told nobody paired when someone did.

### Expected behaviour
1. While the pair step is on screen and the code is live, the station asks for the paired list
   every 5 s, and once more when the page becomes visible again.
2. It stops asking when the code expires, the step closes, or the page is hidden.
3. A newly paired guardian is announced once through the existing announcer
   ("Someone paired"-style key; new key in en, hi/ta pending).

### Unchanged behaviour
- No names are shown. The code request is not repeated on the timer, only the list.

## Bug 4. A family member who pairs in the browser is not told where to wait

### Current behaviour
1. The family member opens the pairing link on a laptop and chooses "Use this browser".
2. The page says "You are paired with Amma. Open Keen in this browser to join a call." and shows
   no link. The standby view that receives the taar is `/seance`, which nothing on the page
   points to. In the device run the laptop stayed on `/pair` through a stage-5 call and got
   nothing, because no Keen page that listens was open.

### Expected behaviour
1. The done state shows one primary action that opens `/seance` in the same tab, where the
   standby view ("Waiting for a call") already lives. Its label is a new key, for example
   "Wait for calls here".
2. The done message stays, and is announced as today.

### Unchanged behaviour
- Telegram pairing is unchanged. Nothing is sent before the family member chooses.
