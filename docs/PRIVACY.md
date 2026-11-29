<!-- draft: owner review -->
# Privacy

Keen listens to private calls of people who may be frightened. This page says what Keen processes,
where, what it keeps, and how to remove it. D-numbers refer to [DECISIONS.md](DECISIONS.md).

Keen is only for calls you are part of. Local law on call monitoring applies to you. This page is
not legal advice.

## What is processed where

| Step | Where | What it sees |
|---|---|---|
| Speech to text | Your browser's own speech service. On Chrome this is Google's speech service. | The audio from the station's microphone. Keen never receives it. |
| Secret-word mask, redaction, the rule engine | On the station, in the browser | The text of the call |
| Signal extraction | Groq, or Cloudflare Workers AI if Groq is busy | The redacted text of the last six utterances, inside a prompt |
| Relay to the family | The session room on Cloudflare | Redacted text, the stage and the risk |
| Taar over Telegram | Telegram | The station nickname, the stage, its plain label and a séance link |

The Worker redacts the text again before it goes to a model and before the room stores it. A model
only proposes signals from a closed list. It does not decide anything.

The consent screen says this before the first listen, in English, Hindi or Tamil.

## What is stored

### On the station device

- Settings, setup status and the station credential, in the browser's `localStorage`.
- The displayed stage and the cut-in and keen flags for the current call, in `sessionStorage`, so
  a reload does not repeat the cut-in (D30). No transcript and no engine state are stored, because
  engine state holds quotes of the call.
- The secret word and the family's recorded voice line, in the browser's IndexedDB.

### On a guardian's device

- Viewer settings and, for a séance guardian, a guardian key for the station.
- A live séance token in `sessionStorage` until the call ends or the token expires. A demo token is
  held in memory only. The token is removed from the address bar when the page opens (D57).

### In the session room (Cloudflare Durable Object)

The room keeps the latest 50 redacted lines of the call (at most 500 characters each) and the call
state. It deletes all of its storage when the call ends, or on an alarm when the session expires
60 minutes after it was created, whichever comes first. A failed delete is retried after 60 seconds.

### In the database (Cloudflare D1)

| Table | What it holds | How long |
|---|---|---|
| `stations` | A random station ID, the nickname you chose (1 to 24 characters), the language, the creation time | Until the station is deleted |
| `guardians` | A random guardian ID, the station, the channel, the language, the creation time, and the Telegram chat ID for a Telegram guardian | Until the guardian is unpaired |
| `pairing_codes` | A nonce, the station, the expiry, when it was used | Deleted by a daily job after expiry |
| `rate_limits` | Counters keyed by a random session ID or by an HMAC of the caller's network address, never the address itself | Deleted by a daily job after the window ends; per-session counters 2 days after creation |
| `telemetry` | Time, route, provider, model, latency, ok, degraded, retry, outcome | Kept; it holds no content |
| `tombstones` | A scam family, stages, explanation keys, a language, a day and a source. No words (D85) | Approved rows stay. Pending rows are deleted after 30 days |

D1 holds no transcript, no caller number, no caller name, no session ID tied to a station and no
call time.

### Logs

Worker logs use a closed set of fields: event name, route, provider, model, outcome, latency or an
error name. They never hold caller text, tokens or request bodies (D81, property P59).

Open item: Cloudflare's Workers Logs are enabled. Whether its invocation logs record request
headers, where tokens travel, has not yet been checked on the dashboard. If they do, they will be
turned off (privacy audit finding P1).

## What never leaves the station

- **Audio.** Keen sends no audio anywhere it controls. The only audio path is the browser's own
  speech service.
- **The secret word.** It is masked as `[WORD]` before any other processing, so it cannot reach a
  model or a séance even if it is said near the station (D34).
- **The family's recording.** It is recorded on the station and played there. It is never uploaded
  (D35).

Replay does not open the private store at all (D90).

## Telegram alerts

A taar sent over Telegram carries the station's nickname, the stage, its plain label and a link to the
séance page. It never carries caller text. The link holds a guardian token in its fragment, valid
until the call ends or 60 minutes pass, whichever is first. Telegram keeps the message, so anyone who
can read that chat can open the séance page until the token expires.

D1 keeps a guardian's Telegram chat ID only while that guardian is paired, and never logs it. Replay
never sends a Telegram message (D52).

## Providers

Keen uses these services to do its work. Each handles data under its own terms. See the provider's
terms for how it stores and uses data.

| Provider | What it receives |
|---|---|
| Your browser's speech service (on Chrome, Google) | Call audio, sent by the browser, not by Keen |
| Groq | Redacted text windows |
| Cloudflare (Workers, Workers AI, Durable Objects, D1, logs) | Redacted text windows, room traffic, the D1 tables above |
| Telegram | Taar messages and the chat IDs of paired guardians |

## Unpair and delete

- **Unpair one family member from the station.** Open `/setup` on the station and go to the pairing
  step. Each paired family member has an **Unpair** button. It deletes that guardian's row,
  including any Telegram chat ID.
- **Stop Telegram alerts as a guardian.** Send `/stop` to @KeenOperatorBot. It deletes every pairing
  for that Telegram chat, on every station, removes the guardian from any live call, and replies with
  the stations it unpaired.
- **Delete the family recording.** Open `/setup` on the station and go to the recording step. It has
  a **Delete** button.
- **Delete the secret word, or everything on a device.** Clear the site's data in the browser
  (settings, site data for `keen.keen-operator.workers.dev`). The app has no button for the secret
  word on its own yet.
- **Delete the station record.** The Worker supports deleting a station with its credential, which
  removes the station row and its guardians and pairing codes. No screen in the app calls it yet.
  Clearing the site's data removes the credential from the device but leaves the station row, which
  holds only the random ID, the nickname, the language and the creation time.

## Redaction

Before caller text leaves the station, and again when it reaches the Worker, Keen replaces long
numbers and typed identifiers with tokens: `[NUM]`, `[CARD]`, `[UPI]`, `[EMAIL]`, `[PAN]` and
`[IFSC]`. One function does this in the browser, the Worker and the tests. It replaces:
- any run of six or more digits, written as ASCII, Devanagari or Tamil digits, as spoken digit
  words in English, Hindi or Tamil, or as a mix, with spaces or common punctuation between
  them, including a run that is split across two utterances;
- card numbers that pass the Luhn check, as `[CARD]`;
- email addresses, UPI IDs, PAN numbers and IFSC codes.
Ordinary speech such as "one minute" or "do din" is left as it is.

A text that ends in a digit waits on the station for the next utterance or 2 seconds, so a number
spoken across a pause is redacted as one number (D15, D71).

### What redaction does not catch
Redaction is a set of fixed rules. It can miss things, and a person should not rely on it as the
only safeguard.
- **Short numbers.** A run of five digits or fewer is kept, so a four-digit PIN or a short OTP
  can pass through.
- **Spoken email and UPI forms.** "ramesh at the rate okbank" is not recognised.
- **Spelled-out letters.** "A B C D E" read one letter at a time is not recognised as a PAN or
  an IFSC code.
- **Filler words inside a dictated number.** "nine eight uh seven six five four" breaks the run
  at "uh".
- **Hindi and Tamil tens words, and "hundred", "thousand", "lakh", "crore".** They end a run
  instead of counting towards it, so "nine hundred ninety nine thousand" is not redacted.
- **Names and addresses.** Personal names, places and street addresses are not redacted.
- **Over-redaction.** Dates and amounts written as digits ("12/05/2026", "1,50,000") become
  `[NUM]`. This is accepted so that numbers are not leaked.
- **Digit-word lists under review.** The Hindi and Tamil digit-word lists are marked pending
  until a fluent speaker reviews them. A spelling that is not in a list is not counted.
Keen stores no audio. Redaction applies to text only.

## Honest limits

- Keen hears the call only through the phone's speaker, on a second device.
- On Chrome, live speech recognition runs through Google's speech service. Keen stores no audio.
- Keen warns and can be wrong. It never hangs up for you.
- It is not legal advice and does not replace reporting to 1930 or cybercrime.gov.in.

## Help

In India, call 1930 or report at cybercrime.gov.in. To check with your bank, call the number printed
on your card.
