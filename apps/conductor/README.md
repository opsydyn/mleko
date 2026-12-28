# Carbon · Timbre

[Play Carbon](dist/Carbon-Timbre.html) · [Listen to A/B comparisons](dist/Timbre-Report.html) · [Open the score](Timbre.mleko) · [Read the language reference](COMPILER.md#carbon-timbre)

Timbre helps a voice or instrument keep its colour as Carbon shifts a deck into key. It also helps a sustained bass note survive tempo changes under a louder sound. This standalone Blood/WASM prototype keeps the main Mleko app and previous builds separate.

![Carbon during a two-deck pitch glide](evidence/TimbreLive.png)

## First listen

1. Open **dist/Timbre-Report.html** locally in Chromium. Start quietly. Choose a vowel and press **Play**. Press **A** for the original transposition and **B** for Timbre. They use the same pitch and playhead. Listen for how the vowel changes. Try the bass probe on headphones or speakers that reproduce 50 Hz.
2. Open **dist/Carbon-Timbre.html**. Press **Play both**. In the example, *Night Current* leads for about seven seconds. The mix then crosses to *Last Ride* over 16 beats, landing on the paired drops. The two decks glide through a one-semitone change.
3. During the overlap, press **T** or click **Timbre** under the title. The player fades the correction in or out over 18 ms without restarting either recording. The difference can be subtle at small shifts. In the player, **A** and **B** control individual decks.
4. Drop a file on either side or drop two files together in deck order. The browser decodes and analyses them locally at 48 kHz. File support depends on the browser and available memory. If there is little evidence for a pitch change, Carbon may leave the pitch alone.
5. Click the sliders beside **Timbre**. Adjust a control or edit the highlighted source. **Apply score** uses a valid draft. **Save .mleko** exports the rules without the recordings. Try lowering **Formants** on bright percussion or increasing **Transients** to back off the spectral correction on attacks.

[Editor](evidence/TimbreEditor.png) · [Transition map](evidence/TimbreMap.png) · [Arrival](evidence/TimbreArrival.png) · [Phone](evidence/TimbrePhone.png) · [Phone editor](evidence/TimbrePhoneEditor.png)

## Write the rule

Place this inside a `carbon` block with `lock` and `harmony`. It works independently of `phrase` and `transition`. Beat and key lock must be on for the player to use it.

```mleko
timbre(formants: 0.85, bass: 0.9, transients: 0.8, enabled: true)
```

The first three fields take numbers from 0 to 1. The optional final Boolean defaults to true. **Formants** restores part of the original spectral envelope. **Bass** controls the separate alignment of the low end within each deck. Handoff's `bass: exchange` still decides which deck carries the bass during a transition. **Transients** reduces the formant correction on short bursts. Older scores keep their sound and original record sizes. A score containing the rule computes the correction even in bypass so it is ready for a live comparison.

## What was measured

The [listening report](dist/Timbre-Report.html) embeds real output from the compiled Wasm renderer. It uses synthetic, stationary diagnostic signals. Both sides have identical endpoint fades and share one volume control. No separate loudness normalisation was applied.

| Test | Bypass | Timbre |
| --- | ---: | ---: |
| Mean absolute resonance error, eight vowel probes | 351.2 Hz | 197.2 Hz |
| Coherent amplitude of the shifted bass, relative to its input target | 48.8% | 92.1% |

The [probe data](evidence/timbre-dsp.json) cover 96 and 145 Hz fundamentals at ±3 and ±5 semitones. The error compares three band centroids with known envelope peaks at 640, 1580 and 3100 Hz. All eight improved. The bass test shifts a 70 Hz tone down six semitones under 347 and 997 Hz tones as speed rises from 0.75× to 1.4×. The [additional low-frequency tests](tests/timbre-bass.test.mjs) isolate bass processing at full strength across 15 combinations of pitch, drift and glide.

* In the [two-channel switching test](evidence/timbre-switch.json), both steady states matched their reference renders exactly. The peak deviation from the predicted 18 ms fade was below 0.00000012 of full scale. All 55 clock samples matched across four runs.
* [Offline Chromium rendering](evidence/timbre-audio.json) measured at most one sample of separation between paired pulses at 48 kHz and a 0.44 cent maximum pitch gap on the test tones.
* [Real-time playback](evidence/timbre-soak.json) ran for 22 seconds on the included recordings. The 588 scheduled stereo buffers included a reference and a correction for each deck. Both corrections contained audio. There were no missed, trimmed or gapped buffers in this run.
* [Player checks](evidence/timbre-player.json) exercise 18 viewport sizes, local file drops, live switching, both lead directions, pause and resume, invalid drafts, control edits and score export. [Listening report checks](evidence/timbre-report.json) cover seven widths, the three embedded pairs, keyboard switching, seeking and measurement export.

This is a whole-mix approximation. Dense material, noisy vowels, large shifts and fast bass changes can still sound different. The controlled measurements cannot predict how a specific recording will sound. Browser checks used muted Chromium. Physical audio hardware, listening quality and long sessions on other machines remain unverified.

## Rebuild and test

Use Blood 0.0.19 and Node 24. The browser tests also need Python 3, Playwright and Chromium on the path. Verify the checksums before rebuilding because test logs and screenshots change.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-timbre.sh --soak
```

The [build log](evidence/timbre-build.log) records 103 native tests, 571 JavaScript tests and the shared engine parity checks. The verification script regenerates the probes and the listening report. Omit `--soak` to skip real-time playback.

[Project licence](LICENSE) · [Blood licence](licenses/blood/LICENSE) · [Third-party notices](licenses/blood/THIRD-PARTY-NOTICES.md)
