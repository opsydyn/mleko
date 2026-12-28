# Carbon · Harmonic matching

[Play Carbon](dist/Carbon-Harmony.html) · [Open the score](Harmony.mleko) · [Compare the audio measurements](dist/Harmony-Report.html) · [Language reference](COMPILER.md#carbon-harmonic-matching)

This standalone Blood/WASM prototype follows changes in key on either deck. The leader keeps its pitch. The follower can move up or down while the existing beat clock follows tempo drift and the phrase planner pairs buildups, drops and breakdowns. The main Mleko app is separate.

![Carbon with key, beat and phrase locks](evidence/Harmony.png)

## First listen

1. Open **dist/Carbon-Harmony.html** locally in a recent Chromium browser. The player, WASM, score and two example recordings are embedded. Set a comfortable volume and choose **Play both**.
2. Select the readout below **Key lock**. The key map shows a snapshot of the source timelines. Select any segment for its time range and confidence. This leaves playback alone. A pale line marks each playhead. When stopped, the map previews the next joint launch.
3. In this build, Carbon estimates C minor on A and G♭ minor on B at the start of the example. It moves B down one semitone to F minor. C minor and F minor are neighbours on the circle of fifths. The two discs show the resulting keys and the gold markings show their positions on that circle. These are estimates of the recordings.
4. Press **K** to compare with key matching off. Beat and phrase matching continue. Choose **Lead** on B to reverse the roles. The key readout names the reason when Carbon leaves pitch alone.
5. Drop one file on either side or two together in A, B order. The browser decodes both locally to 48 kHz. Mono is duplicated and multichannel audio uses its first two channels. File support and maximum duration depend on browser codecs and memory. Analysis reads audio without genre or key tags and needs no network.

[Key map](evidence/HarmonyKeys.png) · [Editor](evidence/HarmonyEditor.png) · [During playback](evidence/HarmonyLive.png) · [Phone](evidence/HarmonyPhone.png) · [Phone editor](evidence/HarmonyPhoneEditor.png)

## Write the harmonic policy

Open **Edit score → Harmony** or choose **Edit harmony** on the key map. Edit a control to change the source, or type in the source to update the controls. **Apply score** commits a valid draft. **Save .mleko** exports the score and authored cues. Your recordings stay local. The demo uses the following rule inside its `carbon` block.

```mleko
harmony(mode: compatible, limit: 3st, confidence: 0.55, change: 4beat, enabled: true)
```

**Compatible** chooses the smallest move to a shared key, a relative major or minor, or an adjacent fifth in the same mode. **Exact** requires the same tonic and mode. A semitone shift preserves mode, so exact matching leaves a major/minor conflict alone. Neither policy moves the leader. The default cap is three semitones in either direction. Lower the cap to limit timbral changes. Raise the confidence threshold to reject more guesses.

An automatic change follows the nearest four-beat boundary in the demo. Short modulations can fall between decisions. Try `change: 1beat` for faster movement. Manual keys, weak estimates and unpitched passages take effect at their source positions. If the pulse is uncertain but both keys are strong, Carbon can still tune from unquantized source time. Set a known tempo and origin under **Routing** to supply the grid.

To correct a key by ear, describe the **input** key at a source beat. The following optional lines force one passage, protect an unpitched break and then resume detection.

```mleko
key(dusk, at: 16beat, value: Bb_minor)
key(dusk, at: 32beat, value: none)
key(dusk, at: 40beat, value: auto)
```

Use flat names such as `Gb_minor` for F♯ minor. Markers are attached to the recording, so they follow repeats, skips and seeks. Switching leads changes which deck is transposed. Changing tempo alone preserves pitch. Beat lock must be enabled and both decks playing for harmonic correction to sound.

| Control | Action |
| --- | --- |
| **Space**, **A**, **B** | Play or pause both decks or either one |
| **L** | Toggle beat lock and suspend or restore the dependent locks |
| **P** | Toggle phrase matching |
| **K** | Toggle harmonic matching |
| **M** | Toggle the score’s automatic crossfader |
| **Section strip → Cue both** | Position both decks before a matched section |

## What was measured

[Interactive report](dist/Harmony-Report.html) · [Audio data](evidence/harmony-audio.json) · [Player checks](evidence/harmony-player.json) · [Continuous playback](evidence/harmony-soak.json) · [Build log](evidence/harmony-build.log)

The tests render through the production transport and WASM with effects bypassed and each deck isolated in one channel. A separate meter measures the PCM. A cent is one hundredth of a semitone.

| Test | Result |
| --- | --- |
| All 24 isolated major and minor triads | All recognized. Silence, broadband noise, single pitches and impulses did not force a key. |
| Sustained test chords with a fixed tempo grid, both lead directions | Automatic matching reduced gaps of around 200 and 100 cents to at most 1.08 cents in the measured windows. The lead channel was sample-identical to bypass. |
| Opposing tempo ramps, impulses and manual key cues | 38 pulse pairs retained, maximum gap 0.563 ms. |
| Sustained test chords plus drifting impulses, **both tempo and key automatic** | B’s change was detected at 8.00 seconds of source audio. The shift changed from −2 to +1 semitones. All 28 pulse pairs landed within 0.584 ms. The largest pitch gap across three peaks in six stable windows was 6.48 cents or less. |
| 90-second muted Chromium run with the two recordings, looping and visuals active | Three paired drops, no lead transposition, no scheduler underruns and no trimmed buffers. |

The scores are estimates of local major and minor tonality. A strong chord can look like a new key. Relative keys, modes, detuning, dense mixes and short passages can be ambiguous. Compatible keys can still contain clashing notes. This renderer shifts the entire follower, including drums and voices. Large shifts, low bass and complex stereo can produce tuning errors or audible changes in timbre. It does not preserve vocal formants. Pitch tests sample steady windows away from changes. The bundled recordings have no independently verified key labels. The tests do not establish listening quality or latency on your audio hardware.

## Rebuild and verify

The player runs without a toolchain. To reproduce the build use Blood 0.0.19, Node 24 and a shell. The browser checks use Python 3 with Playwright and Chromium on the path.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-harmony.sh --soak
```

Check the archive before rebuilding since logs include timings. The build passed 98 native tests, 535 JavaScript tests and the shared engine parity checks. It also builds earlier players for compatibility checks. Omit `--soak` to skip the real-time loop. The test report is regenerated from the measured audio data.

[Project licence](LICENSE) · [Blood licence](licenses/blood/LICENSE) · [Third-party notices](licenses/blood/THIRD-PARTY-NOTICES.md)
