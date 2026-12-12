# Warp coordinates against projectM 4.1.8

11 December 2026 · [ADR-0012](../../docs/adr/0012-milkdrop-fidelity.md) · [Measurements and PNG hashes](measurements.json) · [Collection impact](impact.json) · [Previous audio and decay results](../projectm-4.1.8/RESULTS.md)

A stationary shape drifted **59.5 pixels left and 59.5 pixels up** over 119 feedback steps. It now stays centred, exactly matching native RGB for 120 frames. Across the seven presets from the previous comparison, mean absolute RGB error fell **45.9%**. Two presets now pass every checkpoint. Five still have differences.

Both columns measure the player against the same native 4.1.8 frames. Before is `c18acee`, with audio scaling and decay already corrected. After changes the warp coordinates and per-pixel equation inputs in Authentic. Error is mean absolute difference per colour channel on a 0–255 scale. Lower is better.

## Isolated results

| Fixture | Before error | After error | Passing before → after |
| --- | ---: | ---: | ---: |
| [Transformed and original warp UVs](../fixtures/warp-texel-alignment.milk) | 61.822604 | 0 | 0 → 120 of 120 |
| [Equation y and angle, shader angle](../fixtures/warp-equation-coordinates.milk) | 31.538167 | 0.000016 | 0 → 120 of 120 |
| [Stationary feedback](../fixtures/warp-stationary.milk) | 2.679967 | 0 | 7 → 120 of 120 |
| [First Light stereo border](../fixtures/warp-stereo-border.milk) | 23.494911 | 0.000001 | 1 → 5 of 5 |
| [Frame and pixel aspects without waves](../fixtures/warp-aspect-readout.milk) | 60.980000 | 0 | 0 → 5 of 5 |
| [Default wave without feedback](../fixtures/warp-wave-only.milk) | 0.899927 | 0.899927 | 2 → 2 of 5 |

The first two probes repeat a static readout. In the UV probe the left half reads `uv`, the right half `uv_orig`. At (160, 100) and (481, 301) red and green went from 127 and 255 to the expected 64 and 191. In the equation probe the pixel at (160, 100) went from (112, 180, 23) to (143, 75, 23). The blue channel measures the shader angle, which already matched. Only 12 of 768,000 channel values differ by one level on each corrected equation frame. The revised frames all have the same PNG hash for each of these probes.

The stationary probe draws a white shape once and recirculates it at unity gain. Its red-weighted centre, measured from the top left with the first pixel at (0.5, 0.5), started at (320, 200) in all three runs. At frame 120 the baseline reached (260.5, 140.5). Both revised and native remained at (320, 200). The stereo probe disables waves and draws a white border. A sample inside the border at (600, 200) went from red 193 to the native zero on frame 120.

| Probe | Before | After | Native 4.1.8 |
| --- | --- | --- | --- |
| Stationary, frame 120 | ![Drift](warp-stationary-before-120.png) | ![Centred](warp-stationary-after-120.png) | ![Reference](warp-stationary-native-120.png) |
| Equations, frame 1 | ![Previous signs](warp-equation-coordinates-before-1.png) | ![Corrected signs](warp-equation-coordinates-after-1.png) | ![Reference](warp-equation-coordinates-native-1.png) |

## Presets

Checkpoints are frames 1, 30, 60, 90 and 120. Of the 35 comparisons, 29 errors fell and six were unchanged. Every previously passing checkpoint still passed.

| Preset | Before error | After error | Passing before → after |
| --- | ---: | ---: | ---: |
| First Light | 11.85603 | 9.89567 | 1 → 1 |
| Mleko | 24.32959 | 22.97418 | 0 → 0 |
| Afterglow | 12.66338 | 0.17109 | 1 → 5 |
| Split name (the Dome ps3) | 18.83063 | 0.00004 | 1 → 5 |
| Dragon Science | 26.90658 | 18.51833 | 0 → 0 |
| Postcard from Fractopia | 2.28801 | 0.44449 | 3 → 4 |
| What to do [Phat edit] | 2.27779 | 1.65548 | 4 → 4 |
| **All seven** | **14.16457** | **7.66561** | **10/35 → 19/35** |

Afterglow's frame 60 fell from 50.40% to 0.034% of pixels with a channel more than 16 levels off. Mleko still has 61.70% over that threshold, down from 68.25%. The baseline and reference images below reuse identical files from the previous report, verified by SHA-256.

| Frame 60 | Before | After | Native 4.1.8 |
| --- | --- | --- | --- |
| Afterglow | ![Before](../projectm-4.1.8/afterglow-after-60.png) | ![After](afterglow-after-60.png) | ![Reference](../projectm-4.1.8/afterglow-projectM418-60.png) |
| Mleko | ![Before](../projectm-4.1.8/mleko-after-60.png) | ![After](mleko-after-60.png) | ![Reference](../projectm-4.1.8/mleko-projectM418-60.png) |

## Remaining difference

Ten existing fixtures moved from 16/50 to 45/50 checkpoints. Original rows, warp precision, mesh rows, per-pixel polar precision and translation now match native RGB exactly. Motion vectors pass all five. Shader polar values, shader angle and composite mesh UVs retain their previous passing results.

All five misses come from [warp-aspect-contexts](../fixtures/warp-aspect-contexts.milk), which also draws the default waveform. The aspect-only probe passes all five exactly. Removing the aspect equations and disabling history produces the **same first-frame PNG** as the original fixture in each renderer. Both builds produce identical wave-only PNGs on all five checkpoints. Their frame 1 foreground precision and recall against native are both 9.12%.

| Wave alone, frame 1 | Browser | Native 4.1.8 |
| --- | --- | --- |
| No history | ![Browser](warp-wave-only-after-1.png) | ![Reference](warp-wave-only-native-1.png) |

The next candidate is waveform projection. As a diagnostic only, comparing browser row `y` with native row `399 - y` on the wave-only first frame reduces mean error from 1.42350 to 0.00969. [4.1.8 draws the waveform with a flipped projection](https://github.com/projectM-visualizer/projectm/blob/v4.1.8/src/libprojectM/MilkdropPreset/Waveform.cpp#L58). All reported scores use the original row order. A whole-picture flip worsens Mleko at frame 60. Test waveform placement before feedback separately from warp and composite.

## Preservation

- The 4.1.3 replay produced the same 45 browser PNGs as the baseline, byte for byte. Both passed 42/45 against 4.1.3. Mleko still missed three. The original [552-preset ledger](../classic/phat-held-sum/corpus.json) and all 21 [checksums](../SHA256SUMS) remain intact.
- All 552 source hashes and import kinds agree with the ledger. Over 120 ticks per preset, all 66,240 historical pairs of uniform and storage buffers matched the baseline byte for byte. Serialized GPU stage descriptions also matched after normalising checkout roots in asset URLs.
- Authentic changed the two warp centre constants on every tick. [238 presets](impact.json) also had changes outside those constants on 27,366 ticks. The file's `changed` count records ticks with any such additional difference. These are CPU inputs. The full collection has no new 4.1.8 pixel qualification.
- The [audio and decay](../projectm-4.1.8/RESULTS.md) sequences still pass all 240 frames. Exact matches rose from 135 to 240. The old player measurements for those two sequences come from the prior run of the same bundle. All 30 baseline PNG hashes for its six five-frame cases were reproduced in the new run.

## Local checks

The player built with the existing Vite chunk-size warning. Type checking, lint, formatting and dead-code checks passed. Vitest passed 1,311 tests with nine skipped. The three new browser regressions all failed on the saved baseline for the expected pixel differences. The final Chrome run passed all 180 tests in `first-light`, `programmable`, `fidelity`, `files`, `dj-program` and `rack-program`.

During earlier parallel work, one DJ synthesis test exceeded its timeout and one Disco fader check timed out at the midpoint. The unit suite passed on its own. The two DJ browser tests passed three consecutive runs before the full browser rerun. No timeout or comparison bound changed. The separate native comparisons above retain their failures.

## Reproduction

Apple M4 Pro, Chrome 159.0.8154.58 hardware WebGPU, macOS OpenGL reference, 640 × 400, DPR 1, 60 logical frames/s and synthetic 48 kHz stereo PCM. All native signal traces have the same SHA-256. The [measurement file](measurements.json) records version, source, bundle, trace and PNG hashes plus per-frame metrics. The split-name preset used the existing joined-line native copy. As in the previous comparison, the 4.1.3 client reported GL 500 at setup and before readback. The split-name capture reported a missing texture on unit zero. Readbacks completed. No performance or physical latency claims follow from these stepped renders.

The unchanged [comparison](../../apps/playground/browser/pixels.ts) requires mean error ≤3, at most 3% of pixels over 16 levels on any channel, and foreground precision and recall ≥0.90 when defined. The RGB mask uses any channel over 48, a 16-pixel margin and a two-pixel matching radius.

Use the [native build instructions and capture function](../projectm-4.1.8/RESULTS.md#method-and-reproduction) from the checkout root. The function creates a fresh manifest for each run in Bash or Zsh. Save its path for each baseline replay. Use the same preset files from this checkout in both runs.

```sh
WIDMO_ALL_FRAMES=1 capture "$ref418" verification/fixtures/warp-{texel-alignment,equation-coordinates,stationary}.milk
capture "$ref418" verification/fixtures/warp-{stereo-border,aspect-readout,wave-only}.milk
capture "$ref413" verification/fixtures/warp-{texel-alignment,equation-coordinates,stationary}.milk
```

The wave-only comparison is expected to exit nonzero. Repeat the prior report's seven preset and audio commands. For the ten additional fixtures in `broader`, use temporary copies with a `coord-` prefix so only the common RGB gates run. The retained suite independently enforces the original 4.1.3 bounds. To measure before, build `c18acee` with frozen dependencies in a separate checkout and run its Playwright command with the same absolute manifest path, mask and frame selection. Use distinct output directories.

For the CPU check use the [pinned collection](../classic/RESULTS.md#reproduce-the-collection-run-on-macos) and independent `programmableMilk` instances in both checkouts, once per profile. Fill each preset's declared buffers for ticks 0–119 at 640 × 400, keeping state between ticks. Compare the replay bytes and stages. For Authentic, check storage indices 37 and 38 separately, then compare all other bytes.
