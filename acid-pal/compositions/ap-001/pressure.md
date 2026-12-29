# Pressure — AP-001 listening notes

48 bars at 142 BPM, 52% swing, dry mono. This is a single take per oscillator. No drums, delay, mastering, loudness normalisation or sample layers. The aim is to hear what happens **between** notes.

| Time | Bars | What to listen for |
| --- | --- | --- |
| 0:00 | 1–4 | A bare D-centred cell, ordinary gates, no accents or slides. The filter opens a little each turn. |
| 0:06.76 | 5–8 | The octave drop now slides. Short and tied gates pull against each other. |
| 0:13.52 | 9–16 | Resonance climbs as the melody repeats. A high note starts sliding across the bar line. |
| 0:27.04 | 17–24 | Paired accents, less envelope modulation and a slower upward filter movement. The first long slide chain answers the stabs. |
| 0:40.56 | 25–28 | The filter closes and the notes spread out. |
| 0:47.32 | 29–31 | One, two, then three accented Ds in each bar. Listen for the filter opening further on consecutive hits. Envelope modulation stays low to expose the accent circuit. |
| 0:54.08 | 33–40 | Longer connected runs and offset accents, then the high, resonant sweep. |
| 1:07.61 | 41–48 | Back to the opening figure, a falling cutoff and an exposed final glide. |

## Compare the hardware fit

For the eight-bar comparison between Fitted revisions, use the [Pressure Motion listening guide](../../docs/benchmarks/phase-1-resonance.md). The full performance below compares **A Direct** from bc67d21 with the revised **B Fitted** from 711ca78. B uses the [Din Sync measurements](../../docs/research/dinsync.md) to change the filter envelope, resonance and accent response. Both are ACID PAL synthesis using the same notes, oscillator, swing and slides. Neither contains a recording of the hardware.

Start with `Pressure-saw-AB.wav` or `Pressure-square-AB.wav`. Each 20.28-second file plays three pairs, A then B. Each two-bar excerpt has its own fixed gain and a 3 ms fade at each end.

| Bars | A starts | B starts | Listen for |
| --- | --- | --- | --- |
| 17–18 | 0:00 | 0:03.38 | How far the filter drops after the accented attack |
| 29–30 | 0:06.76 | 0:10.14 | The level and brightness of the second and third accents |
| 37–38 | 0:13.52 | 0:16.90 | The bass beneath the ringing peak as the filter opens |

For the full 81.13 seconds, line up the A and B WAVs from frame zero. Each has one fixed gain for the entire performance. This preserves local changes in level. The target is −22 LUFS integrated, measured with FFmpeg EBU R128. No limiter is used. The four files are 48 kHz mono, 24-bit PCM, 3,894,085 frames each.

| Wave and voice | Gain, dB | Measured LUFS | True peak, dBTP |
| --- | ---: | ---: | ---: |
| Saw A | −0.641 | −22.005 | −3.40 |
| Saw B | −1.471 | −21.995 | −2.40 |
| Square A | −1.950 | −22.000 | −5.58 |
| Square B | −2.269 | −22.000 | −3.38 |

Open **Pressure-Fit.html** in the [player](../../player/README.md) and press **Play** from a fresh start for the same comparison. **Demo** adds its own control movements. In the browser build the four unedited voices agreed with the matched WAVs to within 0.00000024 on a unit scale. In the previous test with the first Fitted voice and eight live edits, headless Chromium on the shared Linux guest reported four underruns totalling 42.6 ms. It reported 512 frames of base latency and 128-frame worklet blocks at 48 kHz. A physical audio interface was unavailable. The offline WAVs are unaffected by those playback misses.

To reproduce the files, use a new destination and install FFmpeg with the ebur128 filter.

```sh
cargo build --locked --release
mkdir -p renders/phase-1-fit/direct renders/phase-1-fit/fitted
for osc in saw square; do
  target/release/acid-pal render compositions/ap-001/pressure.json "renders/phase-1-fit/direct/Pressure-$osc.wav" --wave "$osc"
  target/release/acid-pal render compositions/ap-001/pressure.json "renders/phase-1-fit/fitted/Pressure-$osc.wav" --wave "$osc" --fitted
done
python3 tools/pressure_ab.py renders/phase-1-fit/direct renders/phase-1-fit/fitted renders/phase-1-fit/matched
```

## Reproduce the takes

For the earlier raw comparison, use the ACID PAL directory at 29a0370 with new output filenames.

```sh
cargo build --locked --release
mkdir -p renders
target/release/acid-pal render compositions/ap-001/pressure.json renders/Pressure-saw.wav
target/release/acid-pal render compositions/ap-001/pressure.json renders/Pressure-square.wav --wave square
```

Switch between the tracks at the same position. Both files are 3,894,085 frames at 48 kHz. The square take measured 0.6 LU louder overall. Turn it down by roughly 0.6 dB for a closer level match. The short comparison uses [line.json](line.json) for two passes each. The first 6.76 seconds are from commit 84d1f67. The second 6.76 seconds use the revised voice. The two PCM streams are joined directly with no crossfade.

## Compare the accent sweep

Press **Demo** in [Pressure-Live.html](../../player/README.md) or run `node demo.mjs` in the built player directory to produce a matching WAV pair and a reloadable knob take. This comparison starts at bar 17, so its elapsed time differs from the score display. Both paths use the coupled filter. Listen for a change in the body and release of the accented note.

| Elapsed | Score bar | Cue |
| --- | --- | --- |
| 0:00 | 17 | Five controls start moving from a low cutoff. |
| 0:13.52 | 25 | The cutoff drops and the line thins out. |
| 0:20.28 | 29 | Compare the tail of one accent with the two- and three-hit groups. |
| 0:27.04 | 33 | Listen through the longer slides. |
| 0:33.80 | 37 | Resonance builds into the last sweep. |

## Compare the filter revision

The [live version](../../player/README.md) runs the four voices together in an AudioWorklet. Open **Pressure-Live.html**, select **Filter** and press **Play**. Start on **17 Sweep** to try all five controls. **29 Accents** exposes the fast accent circuit. **37 Slides** lets you compare how the resonance sits over the sliding bass. Use **2 Bars** for repeated passes. The live meter reads sample peaks in dBFS.

The earlier Pressure-AB.html is a self-contained listening copy. It embeds the four full matched takes as lossless FLAC. The waveform shows the selected take and the dBTP readout is its measured true peak. Play or pause with Space, switch filters with A and B and choose saw or square with 1 and 2. The four sources share a start time. Switching uses an 8 ms crossfade. The exported WAVs contain no switching transitions.

Use the raw takes from 29a0370 as A. Render B from the same score using the current binary. The two full-length files per oscillator have the same start and end sample. The [measurement log](../../docs/benchmarks/phase-1-filter.md) lists raw and matched levels. In the full takes, try switching during the repeated D accents around 0:47 and again on the upward sweep near 1:01. Listen for how much of the bass stays under the ringing peak.

For a shorter check, the AB WAVs repeat the exact same two-bar segment with each filter before moving on. The starts of the revised takes are **0:03.38, 0:10.14 and 0:16.90**.

| Previous (A) | Revised (B) | Bars | Listen for |
| --- | --- | --- | --- |
| 0:00.00 | 0:03.38 | 17–18 | The attack and the upward filter sweep |
| 0:06.76 | 0:10.14 | 29–30 | The bass beneath consecutive accents |
| 0:13.52 | 0:16.90 | 37–38 | Ringing on slides as the filter opens |

To recreate the comparison, keep the earlier raw WAVs in renders/phase-1. Use Python 3 and FFmpeg with ebur128 installed. Choose new output directories if the files already exist.

```sh
cargo build --release --locked
mkdir -p renders/phase-1b/raw
target/release/acid-pal render compositions/ap-001/pressure.json renders/phase-1b/raw/Pressure-saw.wav
target/release/acid-pal render compositions/ap-001/pressure.json renders/phase-1b/raw/Pressure-square.wav --wave square
python3 tools/pressure_ab.py renders/phase-1 renders/phase-1b/raw renders/phase-1b/matched
```
