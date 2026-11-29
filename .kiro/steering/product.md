---
inclusion: always
---

# Product: Keen

Keen brings back the telephone operator for scam calls. It runs on a second device beside a
phone on speaker, follows the scam script as it unfolds, speaks up on the call, alerts family
and lets them join before money moves. Kiroween 2026 entry, Resurrection category.

## Problem
Phone scams follow a script: claim authority, accuse, isolate ("tell no one, don't cut the
call"), pressure, then extract (OTP, screen share, a transfer to a "safe account"). The number
changes every day; the script does not. The scam works because the victim is alone on the line,
sometimes for hours.

## Users
1. Older adults, and anyone who panics when an "official" calls. Often on a basic Android phone,
   speaking Hindi, Tamil, or either mixed with English.
2. Their family, often in another city, who want to be pulled in the moment something is wrong.
3. Secondary: people who run scam-awareness sessions.

## Resurrection and theme
Before automatic exchanges, an operator sat on every call, could hear trouble and could plug in
help. Keen revives that role. In Irish folklore the banshee keens to warn *her* family of a
coming loss; Keen keens before the loss. Every themed name must name a real function. If a spooky
element does no work, cut it.

## Vocabulary (use these terms consistently in code, UI and docs)
| Term | Meaning |
|---|---|
| Station | The second device beside the phone on speaker. Listens with the browser's Web Speech API |
| Possession meter | Five stages: 1 Authority, 2 Accusation, 3 Isolation, 4 Pressure, 5 Extraction. Plain label first ("Asking for money"); folklore names only as secondary labels on guardian and Replay views |
| Rite card | One counter-line per stage that the user can say aloud, large, in their language ("I will call back on the official number") |
| Cut-in | At stage 3 the station speaks out loud, so the caller hears that the victim is not alone |
| Guardian | A family member paired with the station: "her family" |
| Taar | The alert a guardian gets, written like an Indian telegram: short and stage-coded. Delivered on the open séance page and as a Telegram message from @KeenOperatorBot, so a guardian whose page is closed still gets it |
| Séance | The guardian's live view: redacted transcript, stage, risk, and **Hang up now**, which tells the station to ask the user to hang up |
| The keen | The stage-5 alert. The full keen plays on guardian screens; the station stays calm and plays the family's own recorded voice, the secret-word rite and the "come tomorrow" ward |
| Graveyard | Redacted "tombstones" of caught scripts. They feed the corpus, Rehearsal ghosts and the red-team agent |
| Replay | The judge path: a recorded call fed through the real engine and real model calls, labelled "Replay: real engine, recorded call" |
| Rehearsal | Practice against a ghost caller |

## Scope (reasons in docs/DECISIONS.md)
- **Must:** engine, redaction and property tests; AI signal layer with fallbacks; station with
  meter, rite cards and cut-in; séance view with taar and Hang up now; taar over Telegram (D12);
  the keen; a demo guardian link that works in a second tab; Replay; a minimal Graveyard; calm
  mode and accessibility; English and Hindi UI plus Tamil (live Tamil only if verified on a
  device); keen-mcp and the red-team agent.
- **Should:** séance push-to-talk; a "summon a new ghost" hook and Kiro Power; Rehearsal with one
  or two ghosts per language; a /lab panel of real telemetry.
- **Do not build:** a post-call checker for pasted text or uploaded audio (D3); more than 8
  script families (D7); anything that hangs up, dials or pays for the user; anything that keeps
  the scammer talking.

## Script families (8)
Digital arrest, courier/customs parcel, bank KYC/account freeze, investment group, electricity
disconnection, relative in trouble, tech support/remote access, job/task scam. Plus benign
look-alikes: genuine bank callbacks that refuse OTPs, deliveries, appointment reminders.

## Tone
Calm, plain and kind. Never certain ("This sounds like a scam", not "This is a scam"). Never
blaming ("Many people get these calls"). Never mirror the scammer's urgency: no countdowns,
sirens, shaking or "!!!". Any alert has at most three short lines and one action.

## Honest limits (say them in README and PRIVACY)
- Keen hears the call only through the speaker, on a second device.
- On Chrome, live speech recognition runs through Google's speech service. Keen stores no call audio; the only audio it keeps is the family message, on the station.
- It warns and can be wrong. It never hangs up for the user.
- It is not legal advice and does not replace reporting to 1930 or cybercrime.gov.in.

## Numbers
Every statistic in the UI, README, Devpost text or video comes from docs/claims.json or a cited
primary source. Never invent a figure or change its rounding.
