# Shape outline coverage and blending against projectM 4.1.8

12 December 2026 · [ADR-0012](../../docs/adr/0012-milkdrop-fidelity.md) · [Measurements and image hashes](measurements.json) · [Baseline](../waveform-4.1.8/RESULTS.md)

The [Mleko preset](../../apps/playground/src/brand/mleko.milk) spells the second shape's flag `thickoutline`. Native projectM looks up `thickOutline` by exact spelling. Case folding caused Widmo to add four offset strokes where native added one. Feedback accumulated that extra light. Authentic now honours the first exact key and reads the integer flag. The shaders, blend factors, preset and comparison thresholds are unchanged.

## Results

Mean absolute RGB channel error on a 0–255 scale. Both builds use the same native frames. Sets overlap.

| Input | Before 3cae6c8 | After | Passing before → after |
| --- | ---: | ---: | ---: |
| Mleko, every frame | 1.258688 | 0.000034 | 37 → 120 / 120 |
| First Light, every frame | 0.002877 | 0.002877 | 120 → 120 / 120 |
| Dragon Science, every frame | 0.000194 | 0.000194 | 120 → 120 / 120 |
| Lowercase, source-over | 0.053587 | 0.000003 | 5 → 5 / 5 |
| Lowercase, additive | 0.070174 | 0.000001 | 5 → 5 / 5 |
| Overlapping fills and outlines | 0.456952 | 0 | 5 → 5 / 5 |
| All ten outline controls | 0.058138 | 0.000067 | 50 → 50 / 50 |
| Seven presets | 0.471991 | 0.321719 | 30 → 33 / 35 |
| Broader 39 inputs | 0.086566 | 0.059595 | 187 → 190 / 195 |

Mleko frame 60 · [before](../waveform-4.1.8/mleko-after-60.png) · [after](mleko-after-60.png) · [native](../projectm-4.1.8/mleko-projectM418-60.png)

Across Mleko's 120 frames, 3,122 of 92,160,000 RGB channel values differed from native, each by one level. The largest fraction of pixels exceeding 16 levels in a frame fell from 8.40% to zero. Native thin and thick controls with canonical keys stayed byte-identical between browser builds. At (190, 200) on the overlap fixture the browser changed from RGB (200, 55, 0) to native (108, 147, 0). The new browser test failed on the baseline and passed after the fix.

Only Mleko changed in the broader set. Postcard from Fractopia and What to do [Phat edit] still miss frame 30. Thin custom lines still miss frames 1, 30 and 60. Investigate custom sample selection next. The 24-input historical 4.1.3 replay reproduced all 120 browser PNGs byte for byte, retaining 117 passes. No prior verification files changed. All 21 retained checksums passed.

## Method and limits

Use the [previous procedure](../waveform-4.1.8/RESULTS.md#reproduction) with baseline `3cae6c8`, the same native manifests for `presets120`, `broader` and `replay`, and separate output directories. The earlier post-change captures are the baseline for those three sets. For new controls run from the checkout root with the [capture function](../projectm-4.1.8/RESULTS.md#method-and-reproduction).

```sh
python3 verification/outline-4.1.8/controls.py "$work/outline"
capture "$ref418" "$work"/outline/*.milk
```

The controls isolate the moving border on a constant background at two blend settings and three thickness settings. Four prefixed copies of retained outline fixtures use the common RGB gate. Frames 1, 30, 60, 90 and 120 were compared at 640 × 400, 60 logical frames/s, Apple M4 Pro, macOS OpenGL and Chrome WebGPU. This measures stepped images. Live latency, other GPUs and full collection parity remain unverified.

Build, types, lint, formatting, dead-code checks and 13 targeted browser tests passed. One DJ synthesis test timed out under concurrent load. The unchanged standalone suite passed 1,319 tests with nine skipped. Vite retained its chunk-size warning.
