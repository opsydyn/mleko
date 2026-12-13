# The four frame-60 misses against projectM 4.1.8

12 December 2026 · [ADR-0012](../../docs/adr/0012-milkdrop-fidelity.md) · [Baseline](../frame-30-4.1.8/after.json) · [Combined build](after.json)

| Field | Finding |
| --- | --- |
| result | complete |
| claim | All four presets that first missed checkpoint 60 pass every tick from 1 through 120. |
| evidence | 264 → 480 of 480 focused frames. All 552 originals passed all five checkpoints, up from 548. |
| remaining uncertainty | Cauldron and Volcano still differ in RGB. The other 548 presets have five checkpoints in this comparison. |
| next | Qualify longer feedback sequences at 1080p on the target hardware before making live performance claims. |

## What changed

[Isolation measurements](isolation.json) separate the baseline waveform from the stored feedback image. The [paired original runs](measurements.json) include all 120 frames with native and browser PNG hashes. The frame numbers below count from one.

| Original | First RGB difference before | First missed gate before | Frames passing | Exact after | Frame 60 mean error |
| --- | ---: | ---: | ---: | ---: | ---: |
| Geiss – Cauldron – painterly 5 | 25 | 55 | 117 → 120 | 24 | 1.490878 → 0.246880 |
| Geiss – Liquid Beats (janky ripple warp reflecto) | 34 | 44 | 52 → 120 | 120 | 9.315919 → 0 |
| cope – the drain to heaven | 4 | 39 | 38 → 120 | 120 | 4.265672 → 0 |
| martin – volcano | 2 | 58 | 57 → 120 | 37 | 0.993624 → 0.002414 |

Mean absolute RGB error across these 480 frames fell from 5.090106 to 0.054925 on a 0–255 scale. Exact frames rose from 67 to 301.

- **Liquid Beats** moved one waveform pixel from native (515, 289) to (514, 289) on frame 31. Three frames later the difference reached the displayed composite. Authentic now rounds the spiral radius, angle and projected vertices at the float32 steps used by the native build.
- **The drain to heaven** missed (413, 49) on frame 4. Clipping the single line's two endpoints in order and projecting from a rounded sample step restored that pixel.
- **Cauldron** matched all 120 waveform-only frames. Two feedback samples first differed by one level on frame 25. The translator now rounds the destination plus the first product of a scalar rotation before applying the second. Differences remain from frame 25, with at most 0.65% of pixels outside the channel tolerance over the sequence.
- **Volcano** also matched all waveform-only frames. A one-level blue difference at (277, 159) entered the feedback image on frame 5. The measured RGB sum fuses the third lane before subtracting a scalar. A later gain applied to the stored difference fuses all three lanes. Small composite differences remain from frame 2.

| Frame 60 | Before | After | Native 4.1.8 |
| --- | --- | --- | --- |
| Cauldron | ![Before](painterly-before-60.png) | ![After](painterly-after-60.png) | ![Native](painterly-native-60.png) |
| Liquid Beats | ![Before](liquid-before-60.png) | ![After](liquid-after-60.png) | ![Native](liquid-native-60.png) |
| The drain to heaven | ![Before](drain-before-60.png) | ![After](drain-after-60.png) | ![Native](drain-native-60.png) |
| Volcano | ![Before](volcano-before-60.png) | ![After](volcano-after-60.png) | ![Native](volcano-native-60.png) |

## Full collection

| Metric | Before | After |
| --- | ---: | ---: |
| Presets passing all five | 548 | 552 |
| Passing checkpoints | 2,751 | 2,760 |
| Frame 1 | 552 | 552 |
| Frame 30 | 552 | 552 |
| Frame 60 | 548 | 552 |
| Frame 90 | 549 | 552 |
| Frame 120 | 550 | 552 |
| Exact RGB frames | 1,127 | 1,135 |
| Mean absolute RGB error | 0.035601 | 0.002103 |

Nine checkpoints gained a pass and none lost one. Only 33 browser PNG hashes changed across 12 presets. Mean RGB error fell at 30 checkpoints and rose at three, all on martin – dont drink and drive (police mix) at frames 60, 90 and 120. The largest increase was 0.00000651 at frame 90.

The [gate](../../apps/playground/browser/pixels.ts) retains mean absolute RGB error ≤3, at most 3% of pixels with any channel off by more than 16, and precision and recall ≥0.90 where defined. See the [checkpoint summary](checkpoint-summary.json), [individual outcomes](cohort-outcomes.json), [error changes](error-changes.json) and [browser hashes](png-hashes.json).

## Reproduction and limits

Follow the [collection procedure](../blur-4.1.8/RESULTS.md#reproduction) with baseline `ced20ae`. The baseline scores are retained. The new build replayed all 552 original files in six groups against the retained 4.1.8 captures. Verify source and native image hashes against [the capture ledger](../blur-4.1.8/png-hashes.json). Eleven native inputs use the existing joined-line rule. [Native warnings](../blur-4.1.8/native-warnings.json) include 122 zero-texture diagnostics and two shader diagnostics. A passing result can therefore include native fallback behaviour.

For the four originals use fresh native output and separate browser builds with `MLEKO_ALL_FRAMES=1` and `MLEKO_RGB_MASK=1`. All 20 overlapping checkpoint images reproduced the native and both browser hashes. For isolation use the same four sources in table order starting at index zero. Replace the composite with `ret=tex2D(sampler_pw_main,uv-0.5*texsize.zw).xyz;` for each raw probe. Also replace the warp with `ret=0.;` for each wave probe. Keep the original preset equations.

This run used Apple M4 Pro, macOS OpenGL, Chrome WebGPU, 640 × 400 at DPR 1, 48 kHz synthetic stereo and 60 logical steps per second. It measures rendered agreement on this setup. It does not measure wall-clock cadence, audio latency or other GPUs.

The broader 4.1.8 suite retained 195/195 passes. All 120 historical 4.1.3 replay PNGs stayed byte-identical, including the three existing misses. The new vertex and translator tests failed before the corrections. The final run passed 1,336 workspace tests with nine skipped, 35 targeted hardware browser checks, production build, type checking, lint, formatting, dead-code checks and 21 retained checksums. Vite warned about chunk size.

Recommendation — needs review.
