# Built-in waveform projection against projectM 4.1.8

12 December 2026 · [ADR-0012](../../docs/adr/0012-milkdrop-fidelity.md) · [Before and after measurements](measurements.json) · [Collection impact](impact.json) · [Previous warp results](../warp-4.1.8/RESULTS.md)

| Field | Finding |
| --- | --- |
| result | complete |
| claim | Authentic places the nine supported built-in waveform modes using the 4.1.8 projection. |
| evidence | All 360 focused frames passed. Mean error fell 93.8% across the same 35 preset checkpoints. |
| remaining uncertainty | Mleko's outline, two originals and a custom wave still miss checkpoints. Full collection pixel parity remains open. |
| next | Isolate the animated shape outline on a blank background before changing the shape renderer. |

## What changed

The baseline is `bf07a5a`, with the previous sound, decay and warp fixes. Both columns compare the browser with the same native projectM 4.1.8 frames. Error is the mean absolute difference per RGB channel on a scale of 0 to 255. Lower is better.

The general renderer and the First Light stereo path now project the built-in wave after smoothing and thick copies. The general renderer preserves the coordinates used for derivative momentum and projects dots before viewport snapping. Mode 6 uses a horizontal line at zero angle. Circle, spiral and derivative waves preserve in-range `wave_mystery` values without the historical extra rounding. The change leaves custom waves, audio analysis, playback and other drawing passes alone.

## Seven presets

Checkpoints at frames 1, 30, 60, 90 and 120. All 35 previously measured baseline images were reproduced. No error rose and no passing checkpoint was lost.

| Preset | Before error | After error | Passes before → after |
| --- | ---: | ---: | ---: |
| First Light | 9.895667 | 0.002415 | 1 → 5 |
| Mleko | 22.974182 | 1.051937 | 0 → 2 |
| Afterglow | 0.171090 | 0.171090 | 5 → 5 |
| Split name (the Dome ps3) | 0.000036 | 0.000036 | 5 → 5 |
| Dragon Science | 18.518328 | 0.000141 | 0 → 5 |
| Postcard from Fractopia | 0.444493 | 0.422838 | 4 → 4 |
| What to do [Phat edit] | 1.655480 | 1.655480 | 4 → 4 |
| **All seven** | **7.665611** | **0.471991** | **19/35 → 30/35** |

| Frame 60 | Before | After | Native 4.1.8 |
| --- | --- | --- | --- |
| First Light | ![Before](first-light-before-60.png) | ![After](first-light-after-60.png) | ![Native](first-light-native-60.png) |
| Dragon Science | ![Before](dragon-science-before-60.png) | ![After](dragon-science-after-60.png) | ![Native](dragon-science-native-60.png) |
| Mleko | ![Before](../warp-4.1.8/mleko-after-60.png) | ![After](mleko-after-60.png) | ![Native](../projectm-4.1.8/mleko-projectM418-60.png) |

Postcard and Phat edit both miss frame 30. Mleko misses frames 30, 60 and 90. The Mleko baseline and native images above reuse the previous files after verifying their hashes.

## Every frame

Each row covers 120 frames with the same 48 kHz stereo input. The second set covers three of the seven presets above. Their five shared checkpoints have identical image hashes and metrics across the two runs.

| Input | Before error | After error | Passes before → after | Exact RGB after |
| --- | ---: | ---: | ---: | ---: |
| [Default circle](../fixtures/warp-wave-only.milk) | 0.984860 | 0 | 41 → 120 | 120 |
| [Mode 6 single line](../fixtures/wave-projection-line.milk) | 1.063860 | 0 | 0 → 120 | 120 |
| [Stereo without feedback](../fixtures/wave-projection-stereo.milk) | 3.042582 | 0.001062 | 46 → 120 | 75 |
| First Light | 12.638809 | 0.002877 | 2 → 120 | 1 |
| Dragon Science | 19.110434 | 0.000194 | 0 → 120 | 2 |
| Mleko | 28.971356 | 1.258688 | 0 → 37 | 0 |

The single-line probe has 17 distinct images over the repeating input. The other two probes each have 120. The stereo probe's worst error is 0.006008. At column 320, the default circle's first lit rows moved from 112, 113, 310 and 311 to the native rows 88, 89, 286 and 287.

| Mode 6, frame 1 | Before | After | Native 4.1.8 |
| --- | --- | --- | --- |
| Single line | ![Before](line-before-1.png) | ![After](line-after-1.png) | ![Native](line-native-1.png) |

### Why Mleko still misses

All 83 misses exceed the 3% changed-pixel limit. Peak changed area is 8.40%. At frame 60 this area fell from 61.70% to 7.84%. All 120 frames passed the mean error and mask criteria.

We changed only the second shape's `border_a` equation to zero in a temporary copy. The waveform, fill, feedback and all other preset inputs stayed intact. **With that outline muted, 0/120 baseline frames passed and 120/120 corrected frames matched native RGB exactly.** The stock preset was left intact. This isolates the remaining difference to rendering with that outline present. The precise blend or coverage mechanism needs its own test.

Separate five-frame controls confirm the waveform alone and the preset without the second shape are both exact. With the waveform disabled instead, the shape-only preset still passes just two of five in both builds.

## Coverage and preservation

- The 15 pre-existing waveform fixtures in `broader` rose from 49 to 72 passes out of 75. All 55 built-in checkpoints are now RGB-exact. The 20 custom-only screenshots were identical before and after. [Thin custom lines](../fixtures/thin-custom-line-rows.milk) still miss frames 1, 30 and 60. This fixture requests 512 samples and separation 120. The upstream custom sampling changes are outside this correction.
- Four additional controls for modes 1, 4 (dots), 5 and 8 matched native RGB at all 20 checkpoints. Together the probes cover modes 0–8. Higher MilkDrop2077 modes are outside the renderer's existing range.
- The 17 audio, warp and coordinate fixtures passed 85/85 checkpoints, up from 80. The previously failing [aspect fixture](../fixtures/warp-aspect-contexts.milk) now matches native RGB on all five.
- The 4.1.3 replay reproduced all 120 baseline PNGs byte for byte across 24 inputs. Both builds pass 117/120 against native 4.1.3, with three existing Mleko misses. The original [552-preset ledger](../classic/phat-held-sum/corpus.json), prior evidence directories and 21 [checksums](../SHA256SUMS) were preserved.
- All 552 hashes and import kinds matched that ledger. For 120 ticks per original, the historical stage descriptions matched after normalising checkout roots in asset URLs. All 66,240 historical uniform and storage buffer pairs were byte-identical. Authentic changed the generated stage description for 541 presets. Storage changed for 107 across 11,408 ticks. In [impact.json](impact.json), `stageChanged` compares Authentic stage descriptions and `changed` counts ticks with different storage. These are renderer inputs. A full 552-preset 4.1.8 image run remains outstanding.

## Local checks

The baseline failed the four built-in row assertions and the mode 6 unit check. The custom-wave control passed on both builds. The final build passed `bun run test` with 1,313 passes and nine skips, plus all 186 Playwright tests across `custom-line`, `first-light`, `programmable`, `fidelity`, `files`, `dj-program` and `rack-program`. The build, type check, lint, format and dead-code checks passed. Vite reported its existing chunk-size warning. These checks are separate from the native comparisons with the failures reported above.

## Reproduction

Apple M4 Pro, Chrome 159.0.8154.58 hardware WebGPU and macOS OpenGL. Captures use 640 × 400 at DPR 1 and 60 logical frames/s. These are stepped image comparisons. They do not measure live cadence or speaker latency. The existing [comparison](../../apps/playground/browser/pixels.ts) requires mean error ≤3, at most 3% of pixels with a channel over 16 levels off, and foreground precision and recall ≥0.90 when defined. The RGB mask uses any channel over 48, a 16-pixel margin and two-pixel matching radius.

The [measurement file](measurements.json) includes source hashes, bundle and comparator identities, PNG hashes and per-frame scores. Previous native frames were reused for unchanged inputs in the broader set. All 95 baseline hashes for the previous report’s broader set reproduced exactly. All runs share the same native signal trace. The split-name reference used the existing joined-line rule. The historical comparator again logged GL 500 at setup and before readback. The previous split-name reference has a texture warning. Readback completed.

Use the [build commands and capture function](../projectm-4.1.8/RESULTS.md#method-and-reproduction) with the [pinned collection](../classic/RESULTS.md#reproduce-the-collection-run-on-macos) at `$PACK`. Run from the revised checkout root with Bash or Zsh. The combined Mleko and shape comparisons are expected to return a nonzero status.

```sh
python3 verification/waveform-4.1.8/controls.py "$work/controls"
MLEKO_ALL_FRAMES=1 capture "$ref418" verification/fixtures/{warp-wave-only,wave-projection-line,wave-projection-stereo}.milk
MLEKO_ALL_FRAMES=1 capture "$ref418" verification/fixtures/first-light.milk apps/playground/src/brand/mleko.milk "$PACK/Milkdrop-Original/3dRaGoNs & Unchained - Dragon Science.milk"
MLEKO_ALL_FRAMES=1 capture "$ref418" "$work/controls/mleko-border-muted.milk"
capture "$ref418" "$work"/controls/{mode-*,mleko-wave,mleko-shapes,mleko-no-outline}.milk
```

Repeat the previous seven-preset and coordinate comparisons. Use the source paths recorded in `broader` and `replay`. The supplementary waveform fixtures used temporary byte-identical copies prefixed with `projection-`, and the ten coordinate fixtures used `coord-`. The prefixes keep the common RGB gates separate from the original fixture-specific 4.1.3 checks in the retained browser suite. For the baseline, build `bf07a5a` with frozen dependencies and pass the same absolute manifests, frame selections and RGB mask to its Playwright command with separate output paths. For the CPU replay follow the [warp procedure](../warp-4.1.8/RESULTS.md#reproduction) comparing both profiles, the entire storage and uniform arrays and generated stages.
