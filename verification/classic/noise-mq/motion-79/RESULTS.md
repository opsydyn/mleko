# Inferno and Quicksand motion vectors at frame 79

The earliest visible difference in both originals comes from the effective alpha at the edge of smooth motion-vector lines. Each draw starts with identical incoming RGBA bytes. Replaying projectM’s exact endpoints, colors and line order on that background reproduced all the ordinary WebGPU outliers. The fixed-endpoint draw also reproduced the ordinary mean absolute RGB error.

| Measurement at 640 × 400 on Apple M4 Pro | Inferno | Quicksand |
| --- | ---: | ---: |
| Native line segments | 2,961 | 2,961 |
| Largest start / end discrepancy in pixels, WebGPU motion map | 0.000046 / 0.001257 | 0.000046 / 0.001257 |
| RGB outliers in ordinary / fixed-endpoint draw | 128 / 128 | 118 / 118 |
| Pixels with unblended alpha difference greater than 16, fixed endpoints | 138 | 138 |
| Maximum blend-only RGB / alpha error, single-fragment pixels | 1 / 1 | 1 / 1 |

Endpoint distances are maximum Euclidean distances in screen pixels, rounded up. The probe evaluates the production endpoint arithmetic on the GPU using all nine captured Mleko parameters and its actual RG16F motion map. Substituting the native map and native parameters gave the same maxima. Every endpoint lay within 0.01 pixels of native transform feedback.

With blending disabled and a transparent target, all 150 unequal alpha pixels had the same count in both presets; 138 exceeded 16 levels. As a separate control we counted native fragments with additive red increments of 1/255, then replayed the native unblended RGBA8 values over the original background through the WebGPU blender. Across 75,868 pixels touched by exactly one fragment, the largest difference was one level in both RGB and alpha. These pixels accounted for 127 of 128 ordinary Inferno outliers and 117 of 118 Quicksand outliers. In each original the last outlier was a pixel with zero native fragments. The blend-only comparison excludes overlap because a last-fragment readout cannot reconstruct the blend sequence.

At pixel (79, 1), projectM produced effective alpha 68. Inferno's native blended red was 68 and its ordinary WebGPU red was 255. Both presets supplied motion-vector alpha 894.0236, so a small error in the line’s coverage can have a large effect before the RGBA8 attachment saturates. The [single-line sweep and affected replay](../motion-edge-sweep/RESULTS.md) test the edge response and measure its effect through frame 120. [Measurements](results.json)

Two fresh runs of all 12 hardware checks produced identical measurements. The instrumented ordinary native renders reproduced all ten prior checkpoint images byte for byte. The native harness logged its existing GL 0x500 setup/readback and unloadable-texture messages. This diagnostic introduces no production shader change. The parity ledger remains at 393 matches, 92 divergences and 67 import failures.

## Reproduction

Start from the disposable native and browser checkouts described in the [first visible draw study](../first-draw/RESULTS.md). Apply native.patch to that instrumented projectM source, rebuild and link the reference. The following commands use the previous MQ batch manifest and a fresh scratch directory. Apply browser patches only in the disposable checkout.

```sh
study=verification/classic/noise-mq/motion-79
MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" python3 "$study/capture.py" "$reference" "$manifest" "$scratch"
patch -p1 <"$study/inputs.patch"
patch -p1 <"$study/controls.patch"
cp verification/classic/motion-vectors/control.spec.js apps/playground/browser/orb-lines.spec.js
cp "$study/orb-inputs.spec.js.in" apps/playground/browser/orb-inputs.spec.js
cp "$study/orb-blend.spec.js.in" apps/playground/browser/orb-blend.spec.js
bun run build
export MOTION_JOBS="$scratch/jobs.json"
for probe in inputs lines blend; do
  bunx playwright test -c apps/playground/playwright.config.ts "orb-$probe.spec.js"
done
```
