# Carbon · Stems

[Open the player](dist/Carbon-Stems.html) · [Compare estimates with known sources](dist/Stems-Report.html) · [Watch the silent preview](evidence/Stems.mp4) · [Read the score](Stems.mleko) · [Language reference](COMPILER.md#carbon-stems)

Stems separates each recording into four estimated parts. Play them together or solo one, let the voice on one deck make space in the other deck's accompaniment, and give every part a visual response of its own. This standalone Blood/WASM build leaves the main Mleko app and previous prototypes separate.

![A transition between two decks with four live parts each](evidence/StemsLive.png)

## Try it

1. Download **dist/Carbon-Stems.html** and open it in a recent desktop Chromium browser that allows local HTML. Both example recordings, the score and the engine are embedded. Wait for the separation progress to finish, then press **Play both**.
2. On deck A, click **S** beside **Drums**. Add **Bass** with its own **S**. Click the two buttons again to bring everything back. Solo works independently on each deck. **M** silences a part even if solo is on. The coloured sliders set the levels.
3. Select **Harmony** on deck B. The example lowers its level in response to deck A's vocals. In the **Sidechain** menu, try deck A's drums instead. Increase **Duck depth** to hear the effect more clearly. **Apply score** commits the change.
4. Select a motion for any part. Try swapping the bass rings and vocal veil. The source updates alongside the controls. Type in the source to update the controls in return. **Save .mleko** keeps the choreography, mix and routing without copying audio.
5. Drop a local recording onto either deck, or two files together in A, B order. The player uses the decoded audio. The arrow beside a part downloads its dry, full-length 48 kHz stereo float WAV. Stack the four files at the same start time in a DAW to hear the original decode.
6. **Stems** hides or restores the controls while the mix keeps playing. **T** toggles Timbre correction. **H** toggles the automated Handoff. **Reduce motion** disables the moving overlays.

[Editor](evidence/StemsEditor.png) · [Phone layout](evidence/StemsPhone.png) · [Phone editor](evidence/StemsPhoneEditor.png) · [Arrival](evidence/StemsArrival.png)

## A small example

Inside a Carbon block with a lock declaration, these rules let a vocal on A lower the accompaniment on B by up to 35% in linear gain. Each part also drives a separate layer. The [full score](Stems.mleko) uses all eight parts.

```mleko
stem(dawn.vocals, gain: 1, motion: veil, depth: 0.85, mute: false, solo: false)
stem(dusk.harmony, gain: 1, motion: threads, depth: 0.7, mute: false, solo: false)
sidechain(dusk.harmony, by: dawn.vocals, depth: 0.35)
```

The four available motions are **veil**, **sparks**, **rings** and **threads**. Choose **none** for audio only. Vocal, drum and bass estimates use spectral and stereo cues. Harmony contains the remaining sound. A centred instrument may be mistaken for a voice. Backing vocals, overlapping percussion, reverberation and mono recordings can be hard to separate. For long tracks, allow about 115 MB per stereo minute per deck, plus browser and export overhead.

## Listen and verify

In the [listening lab](dist/Stems-Report.html), start at low volume. Select a role, press **Play** and use **1–4** to hear the synthetic mix, known source, estimate and residual error at the same instant. Compare mono with stereo. The residual reveals both missing sounds and spill from the other parts.

| Part | Stereo signal-to-error ratio | Mono signal-to-error ratio |
| --- | ---: | ---: |
| Vocals | 15.1 dB | 5.4 dB |
| Drums | 6.8 dB | 6.7 dB |
| Bass | 19.2 dB | 19.2 dB |
| Harmony | 15.6 dB | 7.3 dB |

Higher is closer to the known source. These [controlled measurements](evidence/stems-dsp.json) use a vowel-like signal, short noise bursts, a low tone and independent upper tones. Both tests recombined to within 7.46 × 10⁻⁹ of full scale. The residual part accounts for all unassigned samples, so a good sum alone cannot establish isolation quality. Real recordings require a listening check.

* [Playback and export](evidence/stems-player.json) covered 19 viewport sizes, bidirectional score edits, invalid drafts, switching, dropped audio and all four WAVs. The four exports summed to the browser's decoded reference within 3.73 × 10⁻⁹ of full scale.
* [Offline audio](evidence/stems-audio.json) checked seven live edits. With 250 ms of silent input to settle the compressor and the launch offsets aligned, the neutral and two-semitone renders matched the unsplit reference within 1.2 × 10⁻⁷ of full scale. The test sidechain at depth 0.9 lowered the receiving accompaniment by 3.98 dB and released when the sender was muted.
* [Real-time playback](evidence/stems-soak.json) tracked the two included recordings through a complete handoff over 22 seconds. The test checks for missed, trimmed and discontinuous buffers, changes in pitch interval and loss of beat lock.
* [Pixel comparisons](evidence/stems-art.json) verified all four effects on both decks at phone and desktop sizes. The [preview timing data](evidence/stems-preview.json) record the eight light levels across 240 frames. The video steps the actual clock at 24 fps for export.
* The [build log](evidence/stems-build.log) covers 106 Blood tests, 588 JavaScript tests and the shared engine parity checks. The browser tests used offline, muted Chromium. Physical audio hardware, sustained performance on other devices and subjective listening quality remain unverified.

## Reproduce

Use Blood 0.0.19 and Node 24. The browser checks also need Python 3, Playwright and Chromium. The optional silent clip needs FFmpeg and FFprobe. Verify checksums before rebuilding because timings and captured frames can change.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-stems.sh --soak
python3 -B tools/handoff-preview.py --stems
```

[Project licence](LICENSE) · [Blood licence](licenses/blood/LICENSE) · [Third-party notices](licenses/blood/THIRD-PARTY-NOTICES.md)
