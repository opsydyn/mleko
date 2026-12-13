# First-frame parity against projectM 4.1.8

12 December 2026 · [ADR-0012](../../docs/adr/0012-milkdrop-fidelity.md) · [Baseline](../blur-4.1.8/RESULTS.md)

| Field | Finding |
| --- | --- |
| result | complete |
| claim | All four original frame-one failures now pass every frame of the 120-frame comparison. |
| evidence | 480/480 focused frames and 552/552 first frames passed. |
| remaining uncertainty | 28 presets still diverge at later checkpoints. Full sequences were measured only for the four focused presets. |
| next | Trace the first divergent frame in the 12 presets that first miss at checkpoint 30. |

## Four original presets

Mean absolute error is per RGB channel on a 0–255 scale. A pass uses the existing tolerances. Exact means every RGB channel matches.

| Preset | Frame 1 error before → after | Frames passing before → after | Exact after |
| --- | ---: | ---: | ---: |
| Astral Projection | 0.018707 → 0.000001 | 95 → 120 | 29 |
| Ouboros (Metal Finish 2) | 0.220964 → 0 | 39 → 120 | 120 |
| Butterflies | 4.894996 → 0.000008 | 0 → 120 | 0 |
| Violet Flash | 1.061728 → 0.000003 | 0 → 120 | 0 |

[Per-frame measurements](measurements.json) include hashes for all three images at each tick. The four sequences averaged 11.782389 before and 0.000235 after. No pixel on the four corrected first frames differed by more than 16 levels.

| Frame 1 before | After | Native 4.1.8 |
| --- | --- | --- |
| ![astral before](astral-before-1.png) | ![astral after](astral-after-1.png) | ![astral native](astral-native-1.png) |
| ![ouboros before](ouboros-before-1.png) | ![ouboros after](ouboros-after-1.png) | ![ouboros native](ouboros-native-1.png) |
| ![butterflies before](butterflies-before-1.png) | ![butterflies after](butterflies-after-1.png) | ![butterflies native](butterflies-native-1.png) |
| ![violet before](violet-before-1.png) | ![violet after](violet-after-1.png) | ![violet native](violet-native-1.png) |

## What changed

- **Astral Projection** lost its first custom wave's distribution of points. The 4.1.8 scanner reads digit-only literals via macOS `atoi`. The double-precision evaluator then applies signed 64-bit integer remainder. Correcting only the remainder preserved the wrong seed. [Equation control](../fixtures/eel-wide.milk) reads RGB (189, 125, 128).
- **Ouboros** mentions blur inside a comment. The 4.1.8 sampler search strips comments before deciding to allocate blur. Removing this false allocation restores the first overlay. The [existing comment control](../fixtures/comment-blur.milk) now reads green in Authentic. Replay retains the previous result.
- **Butterflies and Violet Flash** use shader `%`. The comparator's generated GLSL groups `1+n%2` as `1+(n%2)` for integer n. For floating n it emits `mod(n,2)-.5` for `n%2-.5`. The former translation grouped the addition or subtraction first and truncated both operands. [Shader control](../fixtures/shader-mod.milk) reads RGB (255, 128, 191).

The three controls improved from 4 to 15 passes of 15, all RGB-exact after the correction. A separate two-point custom wave with thick dots emitted three single-pixel cells including its smoothed midpoint on this GPU. Dot rasterisation was left unchanged.

## Full collection

[Original baseline](../blur-4.1.8/after.json) · [New ledger](after.json) · [Changes by preset](cohort-outcomes.json) · [Checkpoint summary](checkpoint-summary.json) · [New PNG hashes](png-hashes.json)

| Metric | Before | After |
| --- | ---: | ---: |
| Imported originals | 552 | 552 |
| All five checkpoints passing | 519 (94.02%) | 524 (94.93%) |
| Divergent originals | 33 | 28 |
| Frame 1 passes | 548 | 552 |
| Frame 30 passes | 537 | 540 |
| Frame 60 passes | 530 | 533 |
| Frame 90 passes | 528 | 531 |
| Frame 120 passes | 527 | 530 |
| Passing checkpoints | 2,670 / 2,760 | 2,686 / 2,760 |
| RGB-exact checkpoints | 1,095 | 1,098 |
| Mean absolute RGB error | 0.599216 | 0.508399 |

The four targets and Flexi – Braggadocio gained full matches. Braggadocio shares Astral Projection's integer seed formulas. The renderer gained 16 passing checkpoints and lost none. No checkpoint's mean RGB error rose. Only 23 of the 2,760 browser PNG hashes changed.

The [comparison gate](../../apps/playground/browser/pixels.ts) requires mean absolute RGB error ≤3, at most 3% of pixels with any channel over 16 levels off, and precision and recall ≥0.90 where defined. Passing all five checkpoints does not establish agreement at every intervening frame.

## Verification and reproduction

Use the [previous collection procedure](../blur-4.1.8/RESULTS.md#reproduction) with baseline `a71c026`. The new Authentic build replayed all 552 originals against the previous run's 4.1.8 references. Every source and native checkpoint hash was checked against the [retained hashes](../blur-4.1.8/png-hashes.json). No historical 4.1.3 scores enter this comparison. The same [native warnings](../blur-4.1.8/native-warnings.json) apply, including 122 zero-texture diagnostics and two shader diagnostics. Eleven native sources use the joined-lines convention.

The four focused sequences used fresh native captures and both browser builds with `MLEKO_ALL_FRAMES=1` over byte-identical copies. All 20 overlapping checkpoint images matched the saved baseline and native PNG hashes. For the three controls run the same capture command on `verification/fixtures/{comment-blur,eel-wide,shader-mod}.milk` with five checkpoints. The Apple M4 Pro comparison used macOS OpenGL, Chrome WebGPU, 640 × 400 at DPR 1 and synthetic stereo at 48 kHz with 60 logical steps per second. The retained 39-input suite passed 195/195. Historical 4.1.3 replay reproduced all 120 PNGs byte for byte and retained 117 passes.

The baseline failed the new arithmetic and blur checks. An older radius test used an overflowing integer multiplier. The expanded test now checks both spellings and preserves the historical assertion. The workspace passed 1,329 tests with nine skipped. All 31 targeted Playwright regressions passed, along with build, types, lint, formatting, dead-code checks and 21 retained checksums. Vite reported its large-chunk warning. The corpus command returns nonzero for visual differences. All 552 presets produced complete measurements.

Recommendation — needs follow-up on the remaining 28 presets.
