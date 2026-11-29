# Privacy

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

## Telegram alerts
A taar sent over Telegram carries the station's nickname, the stage, its plain label and a link to the
séance page. It never carries caller text. The link holds a guardian token in its fragment, valid
until the call ends or 60 minutes pass, whichever is first. Telegram keeps the message, so anyone who
can read that chat can open the séance page until the token expires. A guardian can send `/stop` to
the bot at any time to stop getting taar.
