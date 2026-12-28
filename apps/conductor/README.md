# Mleko · Carbon

[Open Carbon](dist/Carbon.html) · [Watch the silent preview](dist/Carbon.mp4) · [Read the score](Carbon.mleko) · [Language reference](COMPILER.md#carbon)

Carbon is a two-deck instrument in the standalone Prism experiments. Each recording drives its own visual field. The score connects their sound and motion. This build is separate from the main Mleko app.

![Carbon playing two independent decks](evidence/CarbonLive.png)

## Hear the conversation

1. Download the standalone HTML and open it in a current browser that supports Web Audio and WebAssembly. It includes the Blood engine and both demo recordings. It starts paused. **Reduce motion** holds the main artwork still during playback.
2. Press **Play both**. Night Current on A and Last Ride on B start together at their original speeds. A moves the fader through a repeating 16-beat curve. Bass from each track briefly lowers the other. B’s hits bring out echoes of A.
3. Leave both running at their original speeds. At about 14.32 s A drops. At 16.65 s B enters a breakdown. The score moves the fader towards A and spreads the filaments until B returns at about 20.62 s. The silent preview shows seconds 11–23 at the same source positions.
4. Drag the crossfader to take over. **Auto mix** returns control to the score. Moving to either end isolates a deck. The two audio files remain unchanged.
5. Press **Sync** on B to match its beat position and speed to A. The speed readout returns B to its original rate when clicked. **Sync** adjusts pitch with speed and matches the current beat once. It does not continuously correct drift or align musical keys.
6. **Edit score** opens the three automation curves. Drag a point, change a value, or select **Routing** to adjust the cross-deck effects. The highlighted source updates with each edit. Changes take effect on **Apply score**. An invalid draft leaves playback intact. **Save .mleko** exports the score without audio.

Drop one local file over the left or right half of the window, use the corresponding **Load** button, or drop two together in A/B order. A replacement starts paused at its original speed and clears looping on that side. The other side keeps its position and controls. The track waveform seeks, the return button jumps to the beginning, and the loop button repeats the whole recording. Small triangles along the waveform mark detected section changes.

| Key | Action |
| --- | --- |
| A or B | Play or pause the corresponding deck |
| Space | Start both or pause both when the page has focus |
| M | Toggle Auto mix |
| Ctrl/Command + Enter | Apply a valid draft in the editor |

## What the two clocks do

Each deck has its own tempo map and beat origin. Pausing the clock deck freezes the cycle while the other deck can keep playing. Cross-deck effects and section-driven fader changes require both decks to be running. When a deck is paused the other still follows the authored crossfader position. Move the fader fully towards the playing side for an isolated listen.

The score names the two audio slots. Opening or dropping a new score leaves the recordings and playheads in place. Matching the current beat, playback speed, looping and manual fader position are performance controls. Applying a score returns the fader to Auto mix. **Save .mleko** stores the instrument rules. Individual audio files, transport positions and manual controls stay in the current session.

## Boundaries

- The browser decodes audio locally into memory at 48 kHz. It needs a supported codec and enough memory for the recordings. The analyser reads the first two channels, or duplicates mono. No tags or network services are used. Long files can take time to load.
- Beat tracking and section labels are estimates. If no reliable pulse is detected, the display reads **Free time** and the fallback clock is 120 BPM. Pin the tempo and origin in source before attempting to sync. A tempo pin fixes that deck’s grid without resampling its audio.
- The Web Audio scheduler queues values every 10 ms, 200 ms ahead. Background tab throttling and prolonged stalls can delay automation. The motion preview was rendered offline. No physical output latency or sustained display frame rate is claimed.
- The player uses a master compressor and a soft ceiling. Start at a comfortable volume. The tests were muted and checked rendered samples in memory. Listening quality remains unverified.

## Rebuild and verify

The bundled player runs without installing development tools. To rebuild, use Blood 0.0.19 and Node 24. The verification script also uses FFmpeg, Chromium and Python Playwright. Add `--film` to render the silent preview again. The source kit includes earlier scores and code for shared compiler regression tests.

```sh
sha256sum -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-carbon.sh --film
```

Run the checksum check before rebuilding, as the evidence includes variable runtime measurements.

| Evidence | What it covers |
| --- | --- |
| [Build](evidence/carbon-build.log) | 87 uncached Blood tests, lint, 472 JavaScript tests and parity for Ice, Lacquer, Phantom Midway and Taffeta |
| [Dual-deck sweep](evidence/carbon-sweep.json) | 2,865 sample positions on both grids, including 396 where the breakdown rule moved the fader |
| [Stereo render](evidence/carbon-audio.json) | Actual 48 kHz browser mixes with and without ducking or echo, isolated gain and delay tests, beat alignment and cancellation |
| [Packed player](evidence/carbon-player.json) | Offline Chromium at 14 window sizes, deck independence, score round trips, live edits, silent WAV and MP3 drops, invalid data and rapid replacement |
| [Silent preview](evidence/carbon-motion.json) | 360 frames of score-driven motion at 1280 × 720, rendered at 30 frames per second of output |

[Initial view](evidence/Carbon.png) · [Beat handoff](evidence/CarbonHandoff.png) · [Score editor](evidence/CarbonEditor.png) · [Routing](evidence/CarbonRoutes.png) · [Phone layout](evidence/CarbonPhone.png)
