---
inclusion: fileMatch
fileMatchPattern: ["apps/web/src/**"]
---
# UI, design and station audio
Design system **Enamel Exchange** (D104, replaces Night Exchange): the operator's switchboard of a
Madras telephone exchange, drawn as bright enamel signboard plates on cream: thick ink rims, flat
colour, heavy lettering readable at arm's length and in sunlight. Taar and Graveyard items are
printed paper: Indian telegram forms and Edmondson card tickets. At Extraction it turns into a
black-bordered mourning card. Tokens: #[[file:apps/web/src/index.css]]

## Visual rules (owner, 29 Nov)
1. **Bright background, strong contrast.** Page background is cream `#FFF8E7`; plates are white or
   flat colour with a 3 px ink rim. Never a dark page background.
2. **Big type, few words.** Body ≥ 20 px everywhere (22 px on the station), page titles ≥ 40 px,
   buttons ≥ 24 px bold, rite card ≥ 40 px. No text below 18 px except Mono IDs/times (≥ 16 px).
   At most two short lines of explanation per section; longer text goes behind a "More" disclosure.
3. **Show, don't tell.** Every screen has one inline-SVG illustration that carries its function
   (the board, a lamp, a cord, a ticket, a telegram). Each list item, setting and help link gets a
   pictogram plus a short label. Numbers become big tiles or bars, not tables (the table may stay
   in a disclosure for screen readers).
4. **Art is ours.** Inline SVG components in `apps/web/src/art/`, flat fills from the tokens, no
   raster stock art, no third-party images, no emoji as art. Each SVG is `aria-hidden` unless it
   carries state, in which case it has a text label beside it.

## Palette (contrast on cream; checked by theme/pairs.prop.test.ts)
| Token | Hex | Role | On cream | White on it |
|---|---|---|---|---|
| cream | #FFF8E7 | page | | |
| plate | #FFFFFF | raised plate, rite card | | |
| ink | #14213D | text, rims | 15.09 | |
| muted | #3D3D3D | secondary text | 10.26 | |
| exchange | #0B3D91 | primary plates and buttons, stage 1 | 9.49 | 10.04 |
| signal | #FFC72C | lit lamp, highlight fill. Fill only, always with an ink rim; ink on it 10.24 | 1.47 | |
| teal | #00627A | stage 2 | 6.55 | 6.94 |
| amber | #8A5A00 | stage 3 | 5.60 | 5.93 |
| rust | #A8321A | stage 4 | 6.32 | 6.70 |
| danger | #B3141E | stage 5, Hang up now | 6.53 | 6.92 |
| safe | #0A6B4A | genuine call, success | 6.17 | 6.53 |
| line | #C9B98F | unlit lamp, dividers (decorative only, with ink rim when it carries state) | 1.83 | |
Focus ring: 3 px `exchange` with a 2 px `signal` halo outside it. The keen card keeps paper
`#FAF6EE`, ink and the 16 px `#000000` mourning border, 7:1.

## Stage pictograms (number + pictogram + lamp position + colour; never colour alone)
1 Authority: rubber stamp. 2 Accusation: pointing finger. 3 Isolation: a cut cord.
4 Pressure: pressure gauge (no clock, no countdown). 5 Extraction: open hand over a coin.
No badges, emblems, uniforms or deities.

## Principles
1. Every themed element does a job. A jack lamp is a guardian's presence; a seated cord means a
   guardian has joined; the border shows risk; the toll ticket is the call report.
2. **She gets quieter as he gets louder.** As the stage rises, the guardian and Replay views
   get more charged (lamps light, jacks ring, the board's edge darkens like scorched paper). The
   elder's station gets calmer and simpler.
3. At stage 5 both views snap to the mourning card: paper background, 16 px black border, three
   lines, one action.
4. One screen, one action, three short lines at most. Nothing to remember.
## Escalation
| Stage | Guardian and Replay views | Station |
|---|---|---|
| 0 | Lamps unlit (line colour, dashed ink rim) | Border 0 |
| 1 | Lamp 1 lit signal yellow, exchange plate | Border 2 px, stage colour |
| 2 | Lamp 2, faint paper grain at the board edge | Border 4 px |
| 3 | Lamp 3, guardian jacks "ring" (0.5 Hz), edge vignette ≤ 8% | Border 6 px, cut-in (it says family was alerted only if a guardian really was); intrusion tone when a guardian joins |
| 4 | Lamp 4, pressure phrases underlined in `rust` | Border 8 px; decorations and secondary panels hide; text +10% |
| 5 | Full keen, **Hang up now** | Mourning card, low cue, then the family's recorded voice |
## Type and layout
- Fonts (OFL, self-hosted, with `OFL.txt` committed): IM Fell English SC for the wordmark and
  Latin ceremonial titles only (≥ 28 px, never body text, never on the keen); Tiro Devanagari
  Hindi and Tiro Tamil for headings; Atkinson Hyperlegible Next for body and UI, falling back to
  Noto Sans Devanagari and Noto Sans Tamil; Atkinson Hyperlegible Mono for times and IDs.
- Station sizes: body 22 px, transcript 20 px, keen headline 44 px, button labels 28 px bold.
  Calm mode adds 25%. Line height 1.5 for Latin, 1.7 for Tamil and Devanagari (check on device).
- Touch targets ≥ 56 px (64 px for primary actions); the keen's action button ≥ 64 px.
- Mobile-first. The station must work one-handed on a 360 px wide Android phone.

## Calm mode
Same bright palette. Text +25%, Tiro headings, lamp strip, mourning border, cords and toll ticket.
No grain, vignette, ringing, ambient motion or IM Fell, and fewer decorative illustrations. It is
the default when setup says the station is for a parent. The keen card looks the same in both
modes.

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
