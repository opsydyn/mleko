# ADR 0006 — Couple the input, VCF output and resonance return

Accepted for the headless voice. This replaces the provisional 32 Hz input and 18 Hz feedback approximations from the earlier slice. The post-VCA DC blocker, oscillator, accents, envelopes, slide, timing and score stay fixed.

## Evidence and limits

Tim Stinchcombe's [core derivation](https://www.timstinchcombe.co.uk/index.php?pge=diode) describes the unbuffered four-pole ladder and half-size bottom capacitor. His [extended analysis](https://www.timstinchcombe.co.uk/index.php?pge=diode2) gives a transfer function, signal-flow diagram and two **different** reference plots. The upper plot is the Laplace approximation, the lower is a component-level simulation. On the latter, at the printed 820 Hz setting, full resonance leaves the midband near −25 dB and a peak around −8 dB near 1 kHz. These are approximate readings from a graph. Neither is a trace of an original instrument. [Whittle's manual](https://www.firstpr.com.au/rwi/dfish/Devil-Fish-Manual.pdf) describes the extra feedback needed for self-oscillation, loss of resonance with heavy drive and the original linear pot.

## Signal path

Use s in radians per second. Factor the extended transfer into paths before combining the feedback. Let f be the core's −180° frequency, with x = s / (2π f √2). The diagram's 820 Hz normalisation corresponds to f = 820 × 2^(1/4) Hz in this convention.

```text
P = 8x^4 + 32x^3 + 40x^2 + 16x + 1
A = s (s+109.9) (s+34) / [(s+97.5) (s+38.5) (s+4.45)]
B = s^2 (s+46.5) (s+4.40) / [(s+97.5) (s+38.5) (s+4.45) (s+7.41)]
C = s^2 / [(s+578.1) (s+20)]
H = 1.06 A C / (P + k B C)
```

The oscillator passes through A. Subtract the resonance return through B at the differential input. The core passes through C before the return is tapped. Each fixed factor uses a trapezoidal low-pass state mixed with direct input. Expand the current-sample dependence of the return through both paths, solve the soft input with two bounded iterations, then advance each state once. The product of direct gains including feedback stays below 0.01 at the highest tuning and lowest supported oversampled rate. No one-sample delay is inserted in the loop.

The printed high-frequency coefficient of 18.7 at maximum would exceed the ideal core's oscillation threshold of 17 as the coupling terms approach unity. Use **k = 15.5 × resonance** to approach the lower plot and keep the stock control below runaway. At that setting our 975.15 Hz crossing gives −24.07 dB at 73 Hz and −7.13 dB near 970 Hz. The peak broadens in the bass. The previous rising gain compensation concealed the drop in bass as resonance increased. A single fixed 5.5× return trim now feeds the VCA. This trim and the soft differential input are voicing choices. A matched instrument sweep would be needed to calibrate voltage, taper, tolerances and nonlinearity.

## Checks

The small-signal test compares a two-second impulse transform against values calculated separately from H(j2πf), at three knob positions and six frequencies. The 0.015 dB tolerance covers bilinear warping below 2 kHz and rounded targets. It tests numerical implementation, not hardware accuracy. Additional tests cover the narrowing peak with increasing cutoff, high drive, ring-down, rapid retuning and operation at the sample-rate limits. The first line's 250 ms RMS references were updated from the new output with the same absolute tolerance.
