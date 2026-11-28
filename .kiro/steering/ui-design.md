---
inclusion: fileMatch
fileMatchPattern: ["apps/web/src/**"]
---

# UI, design and station audio

Design system **Night Exchange**: a Madras telephone exchange on the night shift, in Bakelite
and walnut. At Extraction it turns into a black-bordered mourning card. Tokens:
#[[file:apps/web/src/index.css]]

## Principles
1. Every themed element does a job. A jack lamp is a guardian's presence; a seated cord means a
   guardian has joined; the border shows risk; the toll ticket is the call report.
2. **She gets quieter as he gets louder.** As the stage rises, the guardian and Replay views
   get more haunted (lamps, grain, fog, drone). The elder's station gets calmer and simpler.
3. At stage 5 both views snap to the mourning card: paper background, 16 px black border, three
   lines, one action.
4. One screen, one action, three short lines at most. Nothing to remember.

## Escalation
| Stage | Guardian and Replay views | Station |
|---|---|---|
| 0 | Lamps unlit, silence | Border 0 |
| 1 | Lamp 1 amber, faint grain | Border 2 px |
| 2 | Lamp 2, light vignette | Border 4 px |
| 3 | Lamp 3, guardian jacks "ring", fog starts | Border 6 px, cut-in (it says family was alerted only if a guardian really was); intrusion tone when a guardian joins |
| 4 | Lamp 4, pressure phrases underlined in `keen` | Border 8 px; decorations and secondary panels hide; text +10% |
| 5 | Full keen, **Hang up now** | Mourning card, low cue, then the family's recorded voice |

## Type and layout
- Fonts (OFL, self-hosted, with `OFL.txt` committed): IM Fell English SC for the wordmark and
  Latin ceremonial titles only (≥ 28 px, never body text, never on the keen); Tiro Devanagari
  Hindi and Tiro Tamil for headings; Atkinson Hyperlegible Next for body and UI, falling back to
  Noto Sans Devanagari and Noto Sans Tamil; Atkinson Hyperlegible Mono for times and IDs.
- Station sizes: body 22 px, transcript 20 px, keen headline 44 px, button labels 28 px bold.
  Calm mode adds 25%. Line height 1.5 for Latin, 1.7 for Tamil and Devanagari (check on device).
- Touch targets ≥ 56 px; the keen's action button ≥ 64 px.
- Mobile-first. The station must work one-handed on a 360 px wide Android phone.

## Calm mode ("Day Exchange")
Paper and ink palette, Tiro headings, lamp strip, mourning border, cords and toll ticket. No
grain, fog, drone, red glow or IM Fell. It is the default when setup says the station is for a
parent. The keen card looks the same in both modes.

## Motion
- Nothing flashes more than 3 times a second. Lamps breathe at 0.5 Hz or slower.
- State changes take 200–400 ms ease-out. The cord plug takes 400 ms with one small settle. The
  keen card enters with a 300 ms cross-fade: no zoom, shake or scale.
- Ambient motion stays outside the text plate, at ≤ 8% opacity, in loops of 20 s or longer. It
  stops under `prefers-reduced-motion` and in calm mode.
- Only one thing moves at a time on the station.

## Accessibility
- WCAG 2.2 AA everywhere; 7:1 contrast on the keen card.
- State is never colour alone: each lamp change also updates text and a polite live region.
- The keen card is an `alertdialog` with focus on its one action, dismissed by holding 2 s.
- Every drag has a tap or keyboard alternative. Every icon has a text label.

## Station audio and speech
- Create and resume the `AudioContext` only on the user's "Start listening" tap.
- All sounds are synthesized with the Web Audio API; voice lines are the owner's recordings. Run
  everything through a master gain and compressor. Station cues peak at ≤ −12 dBFS, the guardian
  keen at ≤ −10 dBFS. Every attack is ≥ 10 ms; the keen's first attack is ≥ 0.8 s. Offer a
  "Sound: Calm / Full / Off" setting.
- Intrusion tone when a guardian joins: 400 Hz sine, 0.15 s on, 4.85 s off, at most 3 repeats.
- The station microphone hears the station's own speaker. Pause recognition while the station
  speaks (cut-in, voice lines) and resume afterwards, without creating duplicate utterances.
- Web Speech stops on silence. Restart it automatically and deduplicate final results.
- Hold a screen wake lock while listening. Vibration is a bonus on Android only.

## Avoid
Pumpkins, bats, skulls, purple-and-orange, glitch effects over text, jump scares, the word
"Ouija", deity imagery, real agency logos or emblems, and copy that sounds like an
advertisement. Use plain stage labels first ("Asking for money"); folklore names only as
secondary labels on guardian and Replay views.
