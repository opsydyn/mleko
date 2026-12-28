# Mleko · Carbon Counterpoint

Counterpoint combines the voice, drums, bass and accompaniment of two recordings into one repeating arrangement. The included score trades parts across four scenes in 16 beats. Blood compiles the score to a typed plan and evaluates it in WebAssembly. Web Audio plays the result. The player works offline, separately from the Mleko app.

[Open the player](dist/Carbon-Counterpoint.html) · [Read the score](Counterpoint.mleko) · [Watch the silent preview](evidence/Counterpoint.mp4) · [Compiler reference](COMPILER.md#carbon-counterpoint)

![Counterpoint playing two decks](evidence/CounterpointLive.png)

## Play the arrangement

1. Open the HTML file in a recent desktop browser. Start at low volume and press **Play both**. The example uses two recordings already bundled with Carbon.
2. Drop two local recordings together in A, B order, or replace one by dropping onto that side. Wait for analysis and separation. If a beat grid is unreliable, set the known tempo and origin in the score. The lead deck sets the scene clock.
3. Click any coloured cell to cycle through **A**, **B**, **A + B** and **–** for rest. Shift-click cycles backwards. A change in the current scene takes effect immediately. Other changes wait for their scene. Select a beat heading or **Edit scenes** to adjust timing.
4. Watch the four coloured strands. Each grows from the deck contributing that part. A shared part draws from both sides. The light follows stem level, mute, solo, sidechain and visual depth. Choose **Reduce motion** for a still view.
5. Press **C** to compare scenes with the original mix automation. **M** toggles automatic balance. Playing one deck alone auditions its own stems. **Stems** hides or restores the mixer. The arrow beside a part saves that dry estimate as 48 kHz stereo float WAV.

## The example

| Live beat | Score offset | Vocals | Drums | Bass | Harmony | Incoming fade |
| ---: | ---: | --- | --- | --- | --- | ---: |
| 01 | 0 | A | B | A | B | ½ beat |
| 05 | 4 | A | Both | B | Rest | 1 beat |
| 09 | 8 | B | A | B | A | ½ beat |
| 13 | 12 | Rest | B | A | Both | 1 beat |

The last scene fades back into the first. **Pickup** marks the short lead-in before a recording's first downbeat. The highlighted column shows the incoming scene. The strip meters show the actual blend. A shared part starts at equal power, about −3 dB per source. Perceived loudness depends on the recordings.

## Make it yours

In [Edit scenes](evidence/CounterpointEditor.png), select a source per cell, split a scene with **Add scene**, or change **Start** and **Fade** in beats. The text and controls update each other. Keep the first scene at zero, write up to 16 in increasing order and leave enough space for each fade. The **Stems** tab changes motion, depth, gain and sidechains. Handoff and Counterpoint both control the mix, so the editor switches one off when you enable the other.

```mleko
counterpoint(enabled: true)
scene(0beat, fade: 0.5beat, vocals: dawn, drums: dusk, bass: dawn, harmony: dusk)
scene(4beat, fade: 1beat, vocals: dawn, drums: both, bass: dusk, harmony: rest)
```

**Apply score** commits a valid draft. **Save .mleko** exports the score alone. Reopen it with the same two recordings to recreate the arrangement. A source choice always refers to the matching role in its deck. The full file declares all eight stems and a lock. The complete remix plays live. WAV export is per dry part.

[Phone player](evidence/CounterpointPhone.png) · [Phone editor](evidence/CounterpointPhoneEditor.png)

## Limits and checks

The separator estimates parts from spectral and stereo cues. Harmony includes the residual sound. Especially on dense or mono recordings, voices and instruments can bleed into other parts. A rest can leave an echo tail. Browser codec support and memory limit file size. Budget roughly 115 MB per stereo minute per deck plus browser overhead.

- [Build](evidence/counterpoint-build.log) covers 107 Blood tests, 598 JavaScript tests and shared engine parity for Ice, Lacquer, Phantom Midway and Taffeta.
- [Audio measurements](evidence/counterpoint-audio.json) compare rendered samples with a known reference, using isolated diagnostic tones to separate mixer behaviour from estimation quality. Peak sample error was below 9 × 10⁻⁸ of full scale across the measured windows, including the loop and a live change.
- [Playback](evidence/counterpoint-soak.json) follows 20 seconds of both bundled recordings. The check covers each queued automation row, all four scenes, two complete returns, fixed-rate buffers and deck alignment.
- [Player checks](evidence/counterpoint-player.json) cover layouts from 320 to 1728 px, live routing, an arrangement with 16 scenes, saving, rejected drafts, switching to an older score, and dropping two files. [Pixel checks](evidence/counterpoint-art.json) isolate the strand layer on desktop and phone.
- [Preview data](evidence/counterpoint-preview.json) contain per-frame scene and light values for the 10-second silent clip. The preview steps the actual musical clock at 24 frames per second. It does not measure real-time display performance.

Verification used muted, offline Chromium. Physical playback hardware, listening quality and sustained GPU performance are unverified.

## Reproduce

Use Blood 0.0.19 and Node 24. The browser checks use Python 3, Playwright and Chromium. The optional preview uses FFmpeg and FFprobe. Verify the manifest before running timing and screenshot tests, which refresh the evidence.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-counterpoint.sh --soak
python3 -B tools/handoff-preview.py --counterpoint
```

[Project licence](LICENSE) · [Blood licence](licenses/blood/LICENSE) · [Third-party notices](licenses/blood/THIRD-PARTY-NOTICES.md)
