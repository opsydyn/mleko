# Mleko · Counterpoint / Conductor

Conductor listens to two local recordings and arranges their estimated vocals, drums, bass and harmony. Write the rules for a buildup, drop or breakdown in a typed `.mleko` score. Blood/WASM chooses the parts on the musical grid. Web Audio and the animated strands follow the same choices.

[Open the offline player](dist/Carbon-Conductor.html) · [Watch 14 seconds of choreography](evidence/Conductor.mp4) · [Read the score](Conductor.mleko) · [Compiler reference](COMPILER.md#carbon-conductor)

![Conductor during a drop](evidence/ConductorLive.png)

## Hear the handover

Open the HTML file in a recent desktop browser. Press **Play both** at a comfortable volume. The two included recordings were already part of Counterpoint. Press **C** or click **Adaptive** to compare the live choices with the fixed scenes at the same point in playback.

The example checks every two beats and fades over half a beat. It accepts section confidence of at least 65%. The highest priority qualifying section has focus. During flow the more active deck takes focus. The two traces on each card show the upcoming stem envelopes from A above and B below. The brighter trace and letter show the selected source. The meters below show the actual blend through the fade.

| Lead beat offset | What happens in the example |
| ---: | --- |
| 0 | Flow starts with A on vocals and drums, B on bass and harmony. |
| 10 | [A builds](evidence/ConductorBuild.png). A keeps the drums, B supplies harmony and the bass falls away. |
| 16 | [B drops](evidence/ConductorLive.png). B takes drums and bass while A supplies the voice. The drop has higher priority than A's buildup. |
| 22 | [B breaks down](evidence/ConductorBreakdown.png). Drums and bass rest. The remaining two parts are chosen independently. |
| 32 | A takes focus on its drop. The rhythm section comes back on A and B supplies the vocal. |

## Make your own rules

1. Drop two local files onto the player in A, B order, or drop one onto the side you want to replace. Wait for analysis and separation. Playback uses local audio and requires no account, file tags or server.
2. Click a role card to cycle its rule for the displayed section. Shift-click reverses direction. These edits go live immediately. For precise choices open **Edit rules**. The [visual editor](evidence/ConductorEditor.png) and highlighted text update each other.
3. In the example, try changing the drop's vocals from **Other** to **Auto** or set its bass to **Scene**. Change section priority to decide which musical event wins a conflict. Raise confidence to ignore more uncertain detections.
4. **Apply score** commits a valid draft. **Save .mleko** exports the rules. Load the corresponding recordings separately. The mixer still supports solo, mute, stem level, visual depth, motion and dry WAV export.
5. To start with an older Counterpoint score, open it, choose **Conductor** in the editor and turn it on. The editor adds all four rules. Disabling Adaptive preserves your written scenes and rules.

```mleko
conduct(every: 2beat, fade: 0.5beat, confidence: 0.65, enabled: true)
arrange(flow, priority: 0, vocals: auto, drums: auto, bass: auto, harmony: auto)
arrange(buildup, priority: 0.8, vocals: auto, drums: focus, bass: rest, harmony: other)
arrange(breakdown, priority: 0.9, vocals: auto, drums: rest, bass: rest, harmony: auto)
arrange(drop, priority: 1, vocals: other, drums: focus, bass: focus, harmony: auto)
```

`auto` scores whole combinations using measured stem levels, peaks, rhythm cohesion and contrast between the voice and accompaniment. A silent or muted candidate receives no strength. `focus` follows the winning deck and `other` follows its partner. Use a deck name to pin a role, `both` for an equal-power blend, `rest` for silence, or `scene` to reuse the written pattern. Fixed assignments respect mute and solo.

[Phone layout](evidence/ConductorPhone.png) · [Phone editor](evidence/ConductorPhoneEditor.png)

## Limits

Conductor is a deterministic musical scoring system. It cannot guarantee that two parts sound good together. Vocal and instrumental bleed can be noticeable, especially in mono or dense mixes. Harmony includes residual sound. A rest can leave echo tails. Short events may fall between decision beats. If detection struggles, pin the tempo and origin or write section cues in **Phrases**. Browser codec support and memory limit the files you can load. Allow roughly 115 MB per minute per stereo deck before browser overhead.

## Verification

- The [build log](evidence/conductor-build.log) covers 108 Blood and 612 JavaScript tests, plus shared engine parity. Two 30-minute simulated clock runs exercised opposing tempo drift and both lead decks.
- [Offline rendering](evidence/conductor-audio.json) compared the mixer output against isolated test tones through two competing section maps, confidence rejection, fades, bypass and solo. Peak sample error across the measured windows was below 9 × 10⁻⁸ of full scale.
- The [real-time run](evidence/conductor-soak.json) measured 20 seconds of muted Chromium playback and the scheduled lookahead. It checked both decks' sections, individual gain and light values, interpolation near beat boundaries, beat lock, timing and queue continuity.
- An early run trimmed the second deck's first eight buffers. The player now prepares both decks before committing the start time. The [slow startup test](evidence/conductor-cold.json) adds 240 ms of work to the second deck and verifies that both decks still start together, with every buffer submitted ahead of schedule.
- [Browser checks](evidence/conductor-player.json) exercised 29 viewport widths from 320 to 1728 px, dropped recordings, all eight source choices, switching modes during playback, source round trips, invalid drafts and score downloads.
- The [silent preview](evidence/Conductor.mp4) steps the production clock through 336 frames at 24 fps. Its [frame data](evidence/conductor-preview.json) record sections, positions, choices, confidence, fades and light levels. Capture speed is independent of display frame rate.

Physical listening, sustained real-time performance on other devices and hardware GPU performance remain unverified. This is an independent prototype. The main app and prior Counterpoint release are unchanged.

## Reproduce

Use Blood 0.0.19 and Node 24. Browser checks require Python 3, Playwright and Chromium. The optional preview uses FFmpeg and FFprobe. Verify the package before regenerating reports and screenshots, whose timings can vary.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-conductor.sh --soak
python3 -B tools/handoff-preview.py --conductor
```

[Project licence](LICENSE) · [Blood licence](licenses/blood/LICENSE) · [Third-party notices](licenses/blood/THIRD-PARTY-NOTICES.md)
