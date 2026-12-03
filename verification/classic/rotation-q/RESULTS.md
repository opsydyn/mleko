# Five audio-driven rotation mismatches

| Work receipt | Outcome |
| --- | --- |
| Result | complete |
| Claim | The shared analyzer correction clears all five controlled warp draws and recovers 22 full-corpus matches. |
| Evidence | Native Q traces across 120 frames, identical-input FFT controls, GPU warp readbacks and 2,055 ordinary checkpoint comparisons. |
| Remaining uncertainty | VooV’s Light Pattern diverges on frame 90 with accumulated feedback. Four Airs Of Change vertices retain measurable coordinate error. |
| Next | Locate VooV’s first divergent frame and draw during uninterrupted playback. |

## Ordinary replay

All 411 importable originals ran in hardware Chrome on the M4 Pro at frames 1, 30, 60, 90 and 120. **1850 of 2,055 checkpoints passed**. The change gained 46 passing checkpoints and lost 0. The 552-original ledger now records **342 matches, 69 rendered divergences and 141 import errors**. All 69 visual failures have five completed measurements. No comparisons were skipped. [Corpus ledger](corpus.json) · [Checkpoint changes](checkpoint-summary.json)

PieturP, Airs Of Change, Destiny Star and Torrid Tales pass every checkpoint. VooV’s Light Pattern passes four. At frame 90 its ordinary RGB mean absolute error fell from 67.353 to 7.099, and the fraction of pixels over 16/255 fell from 100% to 19.86%. The gate allows a mean absolute error of 3 and at most 3% outlying pixels. Its fixed-texture result isolates the selected warp draw; the first divergence during normal playback is still open. [Target replay](targets.json)

Type checking, lint, formatting, dead-code analysis, the production build, 413 unit tests and 79 ordinary hardware browser tests passed. Recommendation: merge.

## First shared cause

PieturP integrates cubed treble into q3. The four Rovastar originals integrate weighted audio into q8, including powers up to six. Each uses its register in a rotation equation. We recorded the clock, six audio bands and all 32 frame Q registers immediately after projectM ran the frame equations. In a separate run of the production Widmo evaluator, substituting only projectM’s six incoming bands reproduced PieturP’s q3 exactly. Across all 120 frames the largest residual in the four q8 traces was 2.33 × 10⁻¹⁰. [Frame-by-frame native, prior, substituted and corrected registers](registers.json)

The earliest shared input difference was in the fixed Hann window used before the 1,024-point FFT. All 138,240 damped input samples matched across both channels and all 120 frames. All 512 equalization weights and all 20 components of the complex stage multipliers also matched. Two of the 480 window coefficients differed between projectM’s native float sine and Widmo’s JavaScript calculation. [Coefficient indices, values and window checksum](fft.json)

The fixture ends its loud burst halfway through frame 79. Its normalized treble there was 238.836029 in Widmo and 238.836304 in projectM. Cubing this value explains how a small input difference became a visible rotation error. On *Destiny Star*, correcting coefficient 379 alone left a frame-90 q8 error of 4.9104. Correcting coefficient 469 alone left 0.2213. Using the entire native window reduced the error to 2.33 × 10⁻¹⁰. The production analyzer now shares that fixed table between channels. Across the full fixture all six bands agree exactly with the native trace. The updated audio regression failed against the former implementation and passed with the measured coefficients.

## Frame 90 with the texture held fixed

Each run injected the same SHA-verified native post-motion RGBA8 texture into the original warp shader at 640 × 400 on the Apple M4 Pro. Each shader used its own evaluated mesh. Native tracing preserved the RGB values of all 25 reference checkpoint images. The native harness emitted its existing GL 500 diagnostic on setup/readback. [Draw measurements including alpha and coordinate errors](controls.json)

| Original | Rotation register | Peak absolute register error before → after | Warp pixels over 16/255 before → after |
| --- | --- | ---: | ---: |
| PieturP – IT_MIGHT_BE_EVIL_phat_remix | q3 | 1.409 → 0 | 99,022 → 0 |
| Rovastar & Aderrasi – Airs Of Change | q8 | 3.253 → 1.2 × 10⁻¹⁰ | 40,488 → 0 |
| Rovastar – Destiny Star (Starbrust Mix) | q8 | 5.328 → 2.4 × 10⁻¹⁰ | 108,598 → 0 |
| Rovastar – Torrid Tales | q8 | 1.181 → 5.9 × 10⁻¹¹ | 43,590 → 0 |
| Rovastar – VooV’s Light Pattern | q8 | 0.591 → 3.0 × 10⁻¹¹ | 5,272 → 0 |

For four originals the worst remaining vertex error was under 0.00059 texels. *Airs Of Change* still has four vertices more than one texel from projectM, with a maximum of 493.72 texels. Its translation equations raise radius squared to an exponent inversely proportional to x, and its native translations can be large. Its median coordinate error was 0.000006 texels. Its frame-90 RGB warp had zero outliers. The remaining coordinate error is measured; its precise cause is open. [Per-transform maxima](mesh-fields.json)

## Reproduce

Use the [pinned native build and collection](../RESULTS.md#reproduce-the-collection-run-on-macos) with the same M4 Pro, stereo fixture, seed and manual clock. Apply [native.patch](native.patch) after ordinary seed instrumentation and rebuild the reference executable. Select the five original SHA-256 hashes in controls.json from the corpus manifest and write the selected manifest as jobs.json inside a study directory. Use a separate output directory named for each source hash. Run the native reference for each source with WIDMO_Q_TRACE pointing to q.bin there, WIDMO_TRACE pointing to a separate signals file, and WIDMO_TEXTURE_DIR pointing to the Widmo texture assets. WIDMO_FFT_TRACE on one run records the analyzer parameters and the damped stereo input for this common fixture.

From the corrected Widmo checkout, verify the entire coefficient table and every stereo sample:

```sh
bun verification/classic/rotation-q/check-fft.ts "$WIDMO_FFT_TRACE"
```

The first 1,920 bytes of the FFT capture are the 480 little-endian floats used to generate fft-window.ts; nine significant decimal digits preserve each float32 value. The probe compares this table with the production import. Each native Q trace contains 120 records of 41 little-endian doubles in frame, time, fps, bass, mid, treb, bass_att, mid_att, treb_att and q1–q32 order. Displayed frame 1 corresponds to EEL frame 0.

Apply [registers.patch](registers.patch) to disposable Widmo checkouts of baseline 9f82eb6 and the corrected revision. Copy the saved trace.ts into the same verification subdirectory in both checkouts. Run the following in each as appropriate:

```sh
bun verification/classic/rotation-q/trace.ts "$STUDY" "$OUTPUT" own
bun verification/classic/rotation-q/trace.ts "$STUDY" "$SUBSTITUTION_OUTPUT" native-bands
```

For the original-shader texture control, use [the existing mesh and history probes](../warp-inputs/RESULTS.md#reproduce), the five selected captures, WARP_POST_MOTION=1 and the corrected audio package. For ordinary replay use a fresh uninstrumented build, the full manifest and the collection command with WIDMO_RGB_MASK=1.
