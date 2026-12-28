# Mleko · Rest

[Play Rest](dist/Rest.html) · [Compare all seven gaps in silence](dist/Rest-Guide.html) · [Edit the instrument](Rest.mleko) · [Read the language reference](COMPILER.md#rest)

Rest listens for a repeating attack that goes missing. It lets you borrow a sound from an earlier cycle and decide whether the silence should stay. This standalone experiment is separate from the main app. It uses the shared Blood compiler and audio analysis from Prism.

![The Rest instrument on Night Current](evidence/Rest.png)

## Make your first comparison

1. Download and open `dist/Rest.html` in a current browser with Web Audio and WebAssembly. Everything is in the file. Playback starts paused. Use **Reduce motion** to freeze the moving filaments.
2. Press **Hear lead-in** on the first gap. Three attacks about four beats apart suggest another around 6.04 s. The circular opening widens as the hit approaches. The short preview stops with this gap still selected.
3. Choose one of the three small waveforms to hear it. **Play hit** in the centre plays the chosen sample immediately. Try the second one to borrow the sound at 2.46 s.
4. Press **Fill gap**, then **Hear lead-in** again. The same excerpt now includes the sample at the predicted instant. The ring closes and sends out a ripple. Toggle **Filled** to take the sample away. The preview isolates this one choice, even if nearby gaps also have fills.
5. Try the arrow buttons or the dots on the waveform. Use the large play button to hear the whole piece with all your choices. Drop a local recording anywhere or use **Open audio**. No audio is uploaded and no files are modified.

| Key | Action |
| --- | --- |
| F | Play the remembered sound now |
| A | Toggle the selected fill |
| C | Preview the passage around this gap |
| [ or ] | Select the previous or next gap |
| Space | Play or pause when the page has focus. A focused control retains its usual keyboard action. |

## Make it your own

Use **Edit score** to change the highlighted source or the controls. The other view updates automatically. Blood validates the complete draft before **Apply score** or **Save .mleko** becomes available. To import a score, drop a self-contained Rest file or use **Open score**. Review it and press **Apply score**. A Track uses the current recording. The name in the score is a label.

For a two-beat pattern try a cycle of 2 with a half-beat step. Raise the threshold for fewer, more consistent candidates. If the clock misses the pulse, edit the grid in the source. For example, `grid(beats: 4, bars: 4, origin: 0.1s, tempo: 128bpm)` fixes the first beat at 100 ms and holds 128 BPM. The file saves the instrument rules. Individual fills and the recording stay in this session. A new recording, a different search pattern or grid, or setting answer gain to zero clears scheduled fills.

## What the labels mean

**Kick**, **snare** and **accent** are approximate attack bands. Confidence measures how closely a slot fits a previous pattern. An intentional rest, masked drum or changed arrangement can produce a candidate. The selected sample includes all sounds in the original mix at that time. A gap means the expected attack is weak. The rest of the recording keeps playing.

The detector analyses decoded audio locally before playback and can look ahead. There is no microphone mode. The browser must support the codec and have memory for the whole file. The analysis reads the first two channels at 48 kHz, or duplicates mono. Very long recordings can take time to scan. Detection stops at 65,536 beats or 4,096 candidates. There are up to 32 armed fills and eight simultaneous manual samples. A recording with no matches remains playable.

## Build and verify

Use Blood 0.0.19 and Node 24. The audio and browser checks also use FFmpeg, Python Playwright and Chromium on PATH. No server or installation is needed for the built HTML. The source kit includes the shared compiler and previous scores for regression tests. Rebuilding also generates the earlier players. The Rest player is the dedicated performance surface for this experiment.

```sh
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-rest.sh
```

* [Build log](evidence/rest-build.log) covers 84 Blood tests, 457 JavaScript tests, numerical sweeps and Ice, Lacquer, Phantom Midway and Taffeta parity.
* [Controlled edits](evidence/absence.json) mute the entire stereo mix around each of 20 known attacks, one at a time. One site was already flagged. Among the 19 new sites the detector found 19 with cuts from 80 ms before to 160 ms after, and 16 with cuts from 105 ms before to 108 ms after. There was one other new slot per series. The kick-only filter found 10/20 and 2/20. These are tests on one demo with an 80 ms matching tolerance. They cannot establish accuracy on other music.
* [Transport](evidence/rest-transport.json) and [player](evidence/rest-player.json) exercise muted Chromium using the embedded HTML offline. They check the Web Audio schedule, render both previews into stereo PCM for comparison, test editor round trips, drop MP3 and silent WAV data, and check recovery after invalid input. No human listening or physical output latency measurement was performed.
* [Side-by-side comparison](evidence/RestComparison.png) · [Gap at the playhead](evidence/RestGap.png) · [Score editor](evidence/RestScore.png) · [Phone layout](evidence/RestPhone.png)

Verify the distributed kit with `sha256sum -c CHECKSUMS.sha256` before rebuilding. The verification scripts regenerate evidence including runtime measurements.
