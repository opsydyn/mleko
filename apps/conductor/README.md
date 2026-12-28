# Carbon · Phrase lock

[Play Carbon](dist/Carbon-Phrase.html) · [Read the score](Phrase.mleko) · [Compare the renders](dist/Phrase-Report.html) · [Language reference](COMPILER.md#carbon-phrase-lock)

Carbon matches buildups, drops and breakdowns across two independent recordings. Beat lock follows tempo drift while preserving pitch. Phrase lock decides which sections belong together and where the follower should skip or repeat whole beats. Sound, section-triggered visuals and mix automation use the same playheads. This standalone experiment lives outside the main Mleko app.

![Carbon’s two decks and the upcoming drop](evidence/Phrase.png)

## A first mix

1. Open **dist/Carbon-Phrase.html** locally in a modern Web Audio browser. Both recordings, the editor and the Blood/WASM engine are embedded. Start with a comfortable volume.
2. The two rails above the mixer show source time. Triangles point up for buildups and down for breakdowns. Diamonds mark drops. A curve connects each selected pair. Open this strip for **Section matches**.
3. With the example tracks, A leads. Carbon pairs beat 31 on Night Current with beat 44 on Last Ride. The beat-only starting positions already differ by a beat, so the correction skips 12 beats on B. The score supplies no manual markers. The other detected sections have no corresponding partner.
4. Select **Play both** to hear the full transition. To jump directly to the lead-in, open the pair and select **Cue both**, then play. It positions the decks up to four beats before that match. During playback cueing keeps both decks moving.
5. Drop a recording on either side, or drop two files together in A, B order. Try **Lead** on B. The score changes the leader and follower together and the planner starts again from the current positions.

[Section matches](evidence/PhraseMap.png) · [Phrase editor](evidence/PhraseEditor.png) · [Phone view](evidence/PhrasePhone.png) · [Phone editor](evidence/PhrasePhoneEditor.png)

## Choreograph the arrangement

Open **Edit score → Phrases**. The controls edit the source, and changes in the source update the controls. Choose **Apply score** to commit a valid draft. The original **Timeline** and **Routing** panels remain available. **Save .mleko** exports the rules and manual cue positions. Local recordings and temporary performance controls stay in this session.

```mleko
phrase(length: 16beat, search: 32beat, confidence: 0.65, enabled: true)
pair(buildup, weight: 0.8)
pair(drop, weight: 1)
pair(breakdown, weight: 0.75)
```

- **Length** specifies the preferred number of uninterrupted beats before the shared cue. **Search** limits the correction in beats. Start with a smaller search for fewer skips and repeats.
- **Confidence** filters weak detections. **Weight** sets priority when several matches compete. Zero excludes a section type from matching.
- **Manual cues** replace the automatic markers of one type on one deck. For example, `cue(dusk.drop, at: 44beat)` declares that deck’s drop. Beat zero is the source grid origin. Supply multiple cues to retain multiple drops. Remove the last one to restore detection.
- **P** toggles phrase matching while retaining beat lock. **L** toggles beat lock and suspends or restores phrase matching. **A** and **B** control their individual transports, **Space** controls both, and **M** switches Auto mix. Shortcuts pause while editing or typing.
- The tempo buttons adjust trim in 1% steps. With both decks locked, they control the leader. Click the ratio to reset trim. Each recording keeps its pitch-preserving playback path, including in free playback.

## What happens between sections

The planner scores chronological pairs of the same kind. It favours reliable markers and smaller edits. When a follower would arrive late, it can skip material. When it would arrive early, it can repeat material before that section. Edits are scheduled between accents when possible and use a short crossfade. The leader keeps moving through its own recording. The source files are unchanged.

When there is no suitable pair, the two decks keep their beat lock. If pulse evidence is too weak, set tempo and first beat under **Routing → Source grid**. A manual tempo replaces drift tracking on that deck. Supported matched speeds are 0.5–2×. The editor accepts fractional beat offset in **Routing** for deliberate phase differences. Set it to zero to aim for simultaneous beats.

Section boundaries are estimates. Loose rhythms, false tempo readings, long vocals and complex arrangements can produce poor matches or audible edits. Phrase lock does not infer a lyric boundary or guarantee a downbeat in every genre. The browser decodes both files into local memory at 48 kHz. Codec support and available memory matter. The analyser uses the first two channels or duplicates mono. No network access or metadata is needed. Long browser stalls can exhaust queued audio.

## Verification

[Interactive comparison](dist/Phrase-Report.html) · [Per-section and pitch measurements](evidence/phrase-audio.json) · [Browser evidence](evidence/phrase-player.json) · [Loop test](evidence/phrase-soak.json) · [Build log](evidence/phrase-build.log)

Offline Chromium rendered the two sources into separate output channels with a centred fader and effects bypassed. The example pace curve remained active. Two unlabelled, pulsed noise signals at 120 and 125 BPM had different buildup lengths and level changes. The meter located energy changes in the rendered audio with a 20 ms moving RMS window evaluated every millisecond.

| Measurement | Beat only | Phrase lock |
| --- | ---: | ---: |
| Drop separation | 1,978 ms | 6 ms |
| Breakdown separation | 3,893 ms | 12 ms |

The gradual buildups have no unique acoustic edge. Carbon placed their starts at beats 14 and 18, two beats early on both recordings. This preserved the correct relative spacing. The separate [automatic detection test](tests/phrase-detection.test.mjs) checks all three section types in both leader directions without manual cues.

For known markers, separate 116 and 128 BPM signals used three levels of diagnostic clicks. With either leader all three matched accents landed within one 48 kHz sample. Each channel retained 53 pulses including exactly one accent of each type. A separate pitch run through the edits measured worst deviations of 0.066 and 2.188 cents at 440 and 997 Hz over 67 windows of 400 ms.

The 90-second muted browser run used the actual bundled recordings with both decks looping and the visuals active. The test checks repeated shared drops, phase and scheduling. It does not measure loudspeaker timing or listening quality. All measurements describe these inputs and this browser. The build passed 93 native and 512 JavaScript tests, plus the shared engine parity checks.

## Rebuild from the kit

The player runs on its own. Developers need Blood 0.0.19 and Node 24 to rebuild, plus Python with Playwright and Chromium on the path for browser checks.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-phrase.sh --soak
```

Check the initial archive before rebuilding, since generated logs include variable timings. Omit `--soak` to skip the 90-second real-time loop test. Rebuilding also creates earlier players for legacy tests. **Carbon-Phrase.html** is the new instrument. Earlier engine sources and scores are included to exercise shared compiler compatibility.

[Project licence](LICENSE) · [Blood licence](licenses/blood/LICENSE) · [Third-party notices](licenses/blood/THIRD-PARTY-NOTICES.md)

