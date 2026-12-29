# TB-303 reference notes and the Pressure fit

## Source and scope

Din Sync published [TB-303 reference recordings for x0xb0x builders](https://dinsync.blogspot.com/2010/02/tb-303-reference-recordings-for-x0xb0x.html) on 12 February 2010. The author describes recording their own TB-303 for comparison and keeping gain fixed between plain and accented notes. The [original archive](https://privat.bahnhof.se/wb447909/dinsync/files/x0x-reference.zip) was available and passed integrity checks. The chart is essential for interpreting the WAVs.

These are isolated notes with quiet gaps and no backing track. They are useful as dry references. The post does not document the exact output path, processing, hardware tolerances or a modification history. The knob positions are approximate. The author invited reference use. No redistribution licence for the WAVs was established. Project code, listening files and reports contain no recorded instrument audio. The synthesizer uses no samples from this source.

The archive is 76,492,567 bytes, with SHA-256 `f6aaeb3361f87ed1f215af1e17905562a11f978b8ed350a8e9e2be514917a450`. There are 25 stereo 44.1 kHz, 16-bit WAVs of 2,166,412 frames each. Each holds 16 strikes of the low C on the keyboard, in four groups. The order is plain saw, accented saw, plain square, accented square. A–E set all five knobs to 0, 25, 50, 75 and 100% respectively. File numbers 1–5 vary Cutoff, Resonance, Env Mod, Decay and Accent in that order. Each variable takes 25, 50, 75 and 100%. Some panel positions repeat. There are 400 strikes at 100 listed positions, with 84 distinct settings.

## What the notes showed

For unaccented saw, fit the first 130 harmonics of overlapping short sections against the coupled ladder response. Use the saw's nominal 1/f slope, a nuisance gain and a broad tilt to separate the moving peak from the recording level. Fit the resulting crossing in log frequency to a constant plus an exponential. The calculation is in `tools/estimate_dinsync.py`. It uses the approximate 65.63 Hz fundamental, ten time points from 25 to 1,200 ms, three periods per window below 200 ms and four later. The results are model-dependent estimates. With very low cutoff, few harmonics survive and individual fits can be unstable.

SET-D3 holds cutoff, resonance, decay and accent near 75%. The estimate for the ordinary saw changes as follows.

| Env Mod | Resting crossing, Hz | Excursion, octaves | Decay constant, ms |
| ---: | ---: | ---: | ---: |
| 25% | 747 | 0.96 | 714 |
| 50% | 648 | 1.59 | 698 |
| 75% | 383 | 3.85 | 686 |
| 100% | 275 | 5.38 | 672 |

A deeper filter envelope also lowered the resting frequency. In SET-D5, with the same four other controls, the early accented level relative to the ordinary note was about +0.2, +3.9, +6.7 and +8.0 dB from low to high Accent. These numbers average the two oscillator differences in the first analysis window. The effect of resonance on the relative strength of upper harmonics also changed substantially over the dial.

The [voicing decision](../adr/0010-dinsync-fit.md) describes the chosen approximation. The control curves were tuned by hand using the A, B, D and E groups. SET-C1 through SET-C5 were kept aside until the constants were fixed. The 80 held-out notes still come from the same instrument and session.

## Independent comparison

Render a fresh low C, MIDI 36, with a held gate at each control setting. Use 44.1 kHz, the Pressure drive of 0.39 and identical control values in Direct and Fitted. Neither voice receives a pitch correction or a separate timing or gain fit. Average the two recorded channels. Use the same estimated gate origin of 1.135 seconds plus three seconds per note in every file. Check for quiet before each note and signal in its first 100 ms. This preserves the relative timing of the ordinary and accented attacks. There is no recorded gate signal.

| Physical position | 0% | 25% | 50% | 75% | 100% |
| --- | ---: | ---: | ---: | ---: | ---: |
| Nominal cutoff input, Hz | 160 | 200 | 350 | 790 | 1,300 |
| Ordinary decay input, ms | 72 | 90 | 240 | 650 | 1,000 |

These conversions are estimates informed by the ordinary saw tests, particularly SET-A1 and SET-D4. The other three controls use fractions of travel. The A/B measurements below use the actual rendered waveforms. A smaller error means a closer match on that measure.

| Mean absolute error | 320 development notes, Direct → Fitted | 80 held-out notes, Direct → Fitted | All 400, Direct → Fitted |
| --- | ---: | ---: | ---: |
| Normalised spectral bands, dB | 3.043 → 0.767 | 3.213 → 0.899 | 3.077 → 0.794 |
| Saw bands, dB | 3.069 → 0.709 | 3.264 → 0.919 | 3.108 → 0.751 |
| Square bands, dB | 3.018 → 0.826 | 3.162 → 0.879 | 3.047 → 0.837 |
| Accent lift, dB | 1.668 → 0.400 | 1.019 → 0.396 | 1.539 → 0.399 |
| Level change with resonance, dB | 2.567 → 0.646 | 3.189 → 0.711 | 2.691 → 0.659 |
| High-resonance peak, octaves | 0.739 → 0.081 | 0.759 → 0.115 | 0.740 → 0.083 |

- Use 46 ms windows centred at 25, 55, 90, 140, 220, 350, 600 and 1,050 ms. For spectrum, apply a Hann window, pad to 4,096 samples and sum FFT power between edges at 42, 96, 192, 384, 768, 1,536, 3,072, 6,144 and 12,288 Hz. Divide each band by the total in this range, floor at −40 dB and average absolute dB differences. Quiet bands can hit the same floor. The score is a measure of spectral shape and cannot indicate absolute loudness.
- Accent lift compares the accented and plain RMS levels in each of the first four windows. Use 200 same-wave pairs, 40 held out. For resonance, use only unaccented notes in the five SET-…2 files. Compare the three upper positions against 25% over all eight windows for each wave. That gives 30 level differences per window, six held out.
- The peak statistic uses only 42 unaccented saw notes with resonance at least 75%. Find the maximum of power times frequency squared in the same band. Compare frequency ratios in absolute octaves. Only two held-out notes qualify. Harmonic spacing and the upper measurement limit constrain this statistic. It is a rough indicator of peak tracking.
- SET-E remained the hardest development group, with 1.36 dB average spectral error in Fitted. On SET-A5 at full Accent the model still underestimated the first-window lift by about 3.4 dB. The average improvement does not extend to every window. This set cannot validate slide time, closely repeated accents, other pitches or unit-to-unit variation. See the [separate articulation probe](303-probe.md).

## Reproduction

Use Python 3.11 or newer with NumPy. Only the optional crossing estimator needs SciPy. Tests here used Python 3.12.14, NumPy 2.3.5 and SciPy 1.17.0. Use the original archive directly without extracting or checking in any WAVs.

```sh
cargo build --locked --release
python3 tools/test_dinsync.py
python3 tools/estimate_dinsync.py /path/to/x0x-reference.zip
python3 tools/dinsync.py /path/to/x0x-reference.zip --development
python3 tools/dinsync.py /path/to/x0x-reference.zip
```

The last command prints the metrics for each voice as JSON. The check is optional. Ordinary builds and playback need neither the archive nor Python. See [Pressure listening notes](../../compositions/ap-001/pressure.md#compare-the-hardware-fit) for the separate 48 kHz musical comparison.

## Second calibration for Pressure Motion

The tables above describe the original Fitted voice in commit 06644ef. For the updated voice, I used the same 320 development notes from sets A, B, D and E. I compared six candidates before evaluating the chosen coefficients on SET-C. SET-C has been used to evaluate the first calibration, so it is a repeat check on reserved settings from the same recording session. All the measurements below are absolute errors averaged over the same time windows for each engine. Smaller is closer to this TB-303.

| Measurement | Development, old → new | Reserved, old → new | All, old → new |
| --- | ---: | ---: | ---: |
| Resonance level change, dB | 0.646 → 0.281 | 0.711 → 0.342 | 0.659 → 0.293 |
| Resonance spectral change, dB | 0.766 → 0.607 | 0.813 → 0.605 | 0.776 → 0.606 |
| Accent lift, dB | 0.400 → 0.314 | 0.396 → 0.283 | 0.399 → 0.308 |
| Accented spectrum, dB | 1.106 → 0.841 | 1.094 → 0.947 | 1.104 → 0.862 |
| Accented peak, octaves | 0.238 → 0.124 | 0.153 → 0.081 | 0.234 → 0.122 |
| Ordinary peak, octaves | 0.081 → 0.075 | 0.115 → 0.091 | 0.083 → 0.076 |
| All spectral bands, dB | 0.767 → 0.664 | 0.899 → 0.750 | 0.794 → 0.681 |

The resonance spectral change compares each normalized band against the 25% resonance position on the same unaccented sweep, using all eight windows. The accented spectrum uses the first four windows (25–140 ms) on both waveforms. The accented peak uses those windows on the high-resonance saw subset described above. Each peak measure has 42 notes overall and only two in SET-C. The peak estimator can jump between harmonics.

There are tradeoffs. On development group D the overall spectral error rose from 0.817 to 0.874 dB. On group E resonance level error rose from 0.357 to 0.438 dB. The largest gains in resonance level came from the two darker groups. The reference supplies neither a physical measurement of successive accent buildup nor a slide test. Listening to the original performance remains important.

To repeat the two comparisons, build the release binary at each revision. Run the current `tools/dinsync.py` with the local archive and `--fitted-only --binary /path/to/each/acid-pal`. The analysis never needs the recordings at playback time.
