# Blur timing and the full projectM 4.1.8 comparison

12 December 2026 · [ADR-0012](../../docs/adr/0012-milkdrop-fidelity.md) · [Previous sampling evidence](../sampling-4.1.8/RESULTS.md)

| Field | Finding |
| --- | --- |
| result | complete |
| claim | Authentic now builds blur from the frame used by native 4.1.8. |
| evidence | Both focused presets pass all 120 frames. 519 of 552 originals pass all five checkpoints, up from 370. |
| remaining uncertainty | 33 originals still diverge. Native diagnostics are listed below. |
| next | Trace the four first-frame misses before investigating accumulated feedback. |

## Frame 30

The [native render sequence](https://github.com/projectM-visualizer/projectm/blob/v4.1.8/src/libprojectM/MilkdropPreset/MilkdropPreset.cpp#L98-L158) draws motion vectors on the previous framebuffer. Blur reads that framebuffer before composite reuses it. The previous Widmo build used the current warp output. The fix changes one WebGPU input binding. The blur kernel, shader equations, PCM and comparison thresholds are unchanged.

The [pulse fixture](../fixtures/blur-source.milk) switches a four-colour warp on at frame 30. Before the correction all pixels changed a frame early. The new result matches native RGB on all 120 frames, including the black composite at 30 and its four quadrants at 31.

| Preset | Mean absolute RGB error at 30 | Pixels over 16 at 30 | Passing frames |
| --- | ---: | ---: | ---: |
| Postcard from Fractopia | 1.449585 → 0.000036 | 4.0984% → 0% | 83 → 120 / 120 |
| What to do [Phat edit] | 3.162126 → 0.000008 | 4.6109% → 0% | 86 → 120 / 120 |

| Before | After | Native 4.1.8 |
| --- | --- | --- |
| ![Postcard baseline](postcard-before-30.png) | ![Postcard corrected](postcard-after-30.png) | ![Postcard reference](postcard-native-30.png) |
| ![Phat baseline](phat-before-30.png) | ![Phat corrected](phat-after-30.png) | ![Phat reference](phat-native-30.png) |

[Focused and retained measurements](measurements.json) include PNG hashes. The 39-input suite rose from 193 to 195 passing checkpoints of 195. Only these two presets and Afterglow changed scores. The seven-preset subset rose from 33 to 35 of 35. All 120 historical 4.1.3 replay screenshots stayed byte-identical, retaining 117 passes.

## Full original collection

[Before](before.json) · [After](after.json) · [Changes per preset](cohort-outcomes.json) · [Checkpoint summary](checkpoint-summary.json) · [Image hashes](png-hashes.json)

| Measure | Before | After |
| --- | ---: | ---: |
| Imports | 552 | 552 |
| Five-checkpoint matches | 370 (67.03%) | 519 (94.02%) |
| Divergent presets | 182 | 33 |
| Passing checkpoints | 2,219 / 2,760 | 2,670 / 2,760 |
| RGB-exact checkpoints | 836 | 1,095 |
| Mean absolute RGB error | 3.209444 | 0.599216 |

149 presets gained a full match and 451 checkpoints gained a pass. No pass was lost and no checkpoint's mean error increased. At frames 1, 30, 60, 90 and 120 the passing counts moved from 531, 426, 419, 411 and 432 to 548, 537, 530, 528 and 527.

Six of the 33 divergent presets missed just one checkpoint. Four already diverge on frame 1, where feedback cannot have accumulated. They are Astral Projection, Ouboros (Metal Finish 2), Butterflies and Violet Flash.

Each preset was stepped for 120 frames, with checks at frames 1, 30, 60, 90 and 120. A full match requires all five to pass. Each [comparison](../../apps/playground/browser/pixels.ts) requires RGB mean absolute error ≤3 on a 0–255 scale, at most 3% of pixels over 16 levels in any channel, and precision and recall ≥0.90 when defined. Passing does not imply exact RGB or agreement on unmeasured frames.

All 552 source hashes match the [historical ledger](../classic/phat-held-sum/corpus.json). The two builds imported identical files. Native and browser runs used the same synthetic stereo trace at 48 kHz, 60 logical frames/s, 640 × 400, DPR 1, Apple M4 Pro, macOS OpenGL and Chrome 159.0.8154.58 hardware WebGPU. All native captures used 4.1.8. Eleven references used the existing [joined-line rule](../native/joined-lines.ts). No scores were carried over from 4.1.3.

[Native diagnostics](native-warnings.json) include 122 zero-texture warnings and two undeclared shader identifiers in Stahlregen + Flexi – dots (layered) and Goody – The Shakes. These rows compare actual native output, which can include fallback behaviour. Among the 428 inputs without these diagnostics, full matches rose from 341 to 398. No live presentation, latency or cross-GPU measurements were made.

## Reproduction

Follow the [collection procedure](../classic/RESULTS.md#reproduce-the-collection-run-on-macos) with [build-4.1.8.sh](../native/build-4.1.8.sh) in place of build.sh. Use preset revision `e03b83e3338d8f1ed6cbcf908c719f249ef24288`. Scan and build baseline `58a16ff` and this revision separately. Use one native manifest for both browser builds with separate output directories. This run split the sorted scan into 24 groups by index modulo 24, combined four groups per Playwright run and used four workers. The same procedure works in a single batch. Collect metrics even when Playwright exits nonzero for visual differences. Use [ledger.py](../native/ledger.py) for each build and [closeout.py](../native/closeout.py) on the paired ledgers. Use `WIDMO_ALL_FRAMES=1` on both sides for the pulse and two focused presets.

The changed unit expectation and the new pulse browser assertion both failed against the baseline. A transient Chrome launch error on the first assertion run cleared on retry. The final build passed 28 targeted Playwright checks, type checking, lint, formatting, dead-code checks and all 21 retained checksums. Two DJ synthesis tests timed out under concurrent load. The standalone suite passed 1,326 tests with nine skipped. Vite retained the large-chunk warning.

Recommendation — needs follow-up on the remaining 33 presets.
