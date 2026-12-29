# Dry TB-303 capture for the next comparison

The [Din Sync notes](dinsync.md) cover isolated low C. A recording of this exact phrase would test repeated accents and slides. The supplied WAVs are synthetic references. This exercise isolates the ordinary note, a single accent, three closely spaced accents and a one-octave slide. Use a straight pattern so it can be entered on the original sequencer. Pressure itself has swing and moving controls.

## One bar at 120 BPM

Use the saw oscillator and normal tuning. Aim for D at 73.42 Hz and the octave at 146.83 Hz. Each step is 125 ms. The gate is half a step on an ordinary note.

| Steps | Entry |
| --- | --- |
| 1, 2–4 | D, then three rests |
| 5, 6–8 | Accented D, then three rests |
| 9, 10, 11, 12 | Three separate accented Ds, then rest |
| 13, 14, 15, 16 | D with slide into the upper D, extend the upper D, then rest |

Turn Env Mod and Decay fully down, Accent fully up. Start with Cutoff near the lower third. Record one pass with Resonance fully down, then another with Resonance fully up. Keep the cutoff, oscillator, recording gain and other controls unchanged. A photo of the settings helps estimate the mapping. The model uses 200 Hz base cutoff and 210 ms decay. These are model values, with no verified correspondence to a particular pot angle.

Use the dry line output, no processing or automatic gain. Capture at least one complete bar from a known first downbeat with a margin either side. Multiple repetitions help separate oscillator phase from systematic changes. Keep the original file and note sample rate, tempo, tuning, signal path and the downbeat sample. The analyser reads mono 16-, 24- or 32-bit integer PCM WAV. Align to the sequencer trigger rather than trimming each onset to its first audible sample.

## Generate the synthetic controls

From the package root, choose a fresh directory. This renders the [probe score](../../tools/probe.json) through the player's Direct, Sweep and Fitted outputs with the same Pressure trims. The comparison within a recording uses the first ordinary note as its level reference.

```sh
mkdir -p renders
cargo run --locked --release --features player --example probe -- renders/probe
python3 tools/measure-probe.py renders/probe/*.wav
```

For a hardware WAV add `--start N` with the zero-based downbeat frame. Measure each pass separately. Compare the 0–20 ms attack, 10–60 ms body and 80–100 ms tail against step 1's body. Check how steps 9–11 evolve as resonance increases. Audition the glide from 1.625 s for pitch and envelope continuity. The time windows alone cannot distinguish filter gain, oscillator phase and amplifier gain. Use the dry files for spectral and pitch analysis before adjusting any parameters.

## Synthetic check

At full resonance, with the bundled score, these are the 80–100 ms windows relative to the ordinary body in each file. The table is a reproducibility check for the two models.

| Step | Direct dB | Sweep dB |
| --- | ---: | ---: |
| 1, plain | −29.55 | −29.55 |
| 5, isolated | −11.76 | −9.81 |
| 9, first | −12.32 | −10.37 |
| 10, second | −12.10 | −9.82 |
| 11, third | −10.90 | −8.64 |

The third hit's body rose by 0.39 dB between the two versions while its tail rose by 2.26 dB. The analyser uses per-file normalisation, so the small fixed trim difference cancels here. The larger relative tail remains a prediction to check against the hardware.

## Fitted, repeated accents and slides

The probe also renders Fitted and checks that both comparisons produce exactly the same Direct samples. With full resonance and the supplied one-bar pattern at 120 BPM, the following levels are in dB relative to the ordinary note's 10–60 ms body.

| Step | 0–20 ms | 10–60 ms | 80–100 ms |
| --- | ---: | ---: | ---: |
| 1, plain | −1.76 | 0 | −36.81 |
| 5, isolated | +8.78 | +7.84 | −2.26 |
| 9, first | +7.45 | +7.63 | −2.57 |
| 10, second | +8.45 | +7.41 | −2.49 |
| 11, third | +9.11 | +7.98 | −0.68 |

The third tail is 1.89 dB above the first of the three. The bodies do not increase monotonically. Oscillator phase, emphasis of individual harmonics by the resonant filter and amplitude decay all affect this measurement.

To isolate accent memory, start two fresh Fitted sources on the same three consecutive accented sixteenths with a 7/12 gate. Set Env Mod to zero on both. Turn Accent fully up on one and fully down on the other. Both use the short envelope. Take log₂ of their instantaneous cutoff ratio before filtering. This measures the sweep contribution in octaves. With resonance at maximum, the peaks at 48 kHz were as follows.

| BPM | First | Second | Third |
| ---: | ---: | ---: | ---: |
| 100 | 1.515 | 1.815 | 1.853 |
| 120 | 1.515 | 1.909 | 1.975 |
| 142 | 1.515 | 2.003 | 2.106 |
| 180 | 1.515 | 2.133 | 2.315 |

The first sweep peaks 3.79 ms after the trigger at minimum resonance and 56.17 ms after it at maximum. The [stock circuit description](https://www.firstpr.com.au/rwi/dfish/Devil-Fish-Manual.pdf), pages 4–5, describes a lag at high resonance and retained C13 charge that raises subsequent peaks. The increasing peaks and their dependence on tempo agree qualitatively. The values in the table are model predictions. The [public recordings](dinsync.md) cannot establish their accuracy.

### Independent slide measurement

Run the checks from the package root. The PCM estimator uses the Python standard library and the native release binary.

```sh
cargo build --release --locked
python3 tools/measure_glide.py
cargo test --release --locked --lib voice::tests::fitted -- --nocapture
```

The estimator renders straight ascending and descending octaves at 110–220 and 220–440 Hz. Use a 6 kHz cutoff, minimum resonance and a saw to expose the falling edge of each cycle. Locate strong peaks in the negative first difference with a parabolic sub-sample correction. Estimate frequency from the interval between edges at its midpoint. Fit a straight line to log distance from the target pitch in cents between 5 and 65 ms. The negative reciprocal slope gives the glide time constant. This test uses a free intercept to absorb the short filter and decimator delay.

Across 24 estimates at 44.1, 48 and 96 kHz, Direct gave 21.989–22.018 ms and Fitted gave 21.986–22.022 ms. The estimated residual distance after 60 ms was 79.15–80.02 cents. The nominal 100 kΩ and 220 nF network gives a 22 ms time constant and 78.5 cents before signal-path delay. The acceptance band of ±0.5 ms is a software regression check for this estimator. See [the timing decision](../adr/0005-articulation.md) for component evidence and [Whittle's slide investigation](https://www.firstpr.com.au/rwi/dfish/303-slide.html) for the gate and destination relationship. The latter carries the author's own qualification about sequencer timing.

The onsets remain on the destination step. A separate test changes target before pitch settles and checks continuity of pitch and both envelopes. There is no direct measurement here of the glide time or repeated accents on an individual TB-303. Keep the existing sound until a better reference distinguishes model error from recording and unit variation.
