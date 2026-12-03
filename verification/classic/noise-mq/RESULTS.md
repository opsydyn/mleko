# Medium-quality 2D noise

projectM 4.1.3 builds a 256 × 256 RGBA8 texture on a four-texel lattice. The native generator seeds from the wall clock. The comparison build pins seed 1 for the full-size LQ, MQ and HQ textures. Reading RGB and alpha from the native GPU recovered all 262,144 bytes of Widmo’s generated MQ texture, SHA-256 `f0cd823ed98fc99682faa8a0901a9fcc036427b1da24a676b6dc94c40893d0a6`. All five originals read MQ in the warp stage. [Native shader reads](native-reads.json) · [Texel fixture](../../fixtures/noise-mq-texels.milk)

The WebGPU fixture had zero pixels outside tolerance at all five checkpoints, with a mean absolute channel difference of 0.041 on the 0–255 scale. The sampler fixture uses fractional coordinates crossing texture boundaries, exposing linear-repeat red and alpha and point-repeat green in the output. At each checkpoint, swapping the native filters changed those channels by an average 8.08, 7.99 and 7.92 levels. Switching to clamp changed them by 63.63, 54.79 and 59.77. [Native counterfactuals](controls.json) · [WebGPU comparison](fixture/metrics.json)

## Original replay

All 552 source hashes matched the baseline. The 482 prior graph imports generated identical stage shaders and none of their sources reference MQ. Their measurements carry forward. All three newly importable originals completed five 640 × 400 checkpoints on the Apple M4 Pro.

| Original | Passing frames | First remaining difference or blocker |
| --- | --- | --- |
| ORB – Inferno | 1, 30, 60 | Frame 90, 18.70% of pixels outside tolerance |
| ORB – Pastel Primer | 1 | Frame 30, 74.08% outside tolerance |
| ORB – Quicksand | 1, 30, 60 | Frame 90, 9.12% outside tolerance |
| ORB – Quicksand Lab | No replay | Composite array initializer `const float4 samples[5]` |
| martin – funky illusions | No replay | Composite prelude with helper functions reaches `Expected shader declaration terminator` |

All seven passing original checkpoints were black in both renderers. All eight visible checkpoints diverged. A subsequent controlled replay traced the earliest visible differences to motion vectors in Inferno and Quicksand and custom waveform 0 in Pastel Primer. [First visible draw measurements](first-draw/RESULTS.md) The corpus now has **393 matches, 92 divergences and 67 import errors**. [Per-frame measurements](corpus.json) · [Cohort diagnostics](targets.json)

## Reproduction

Build a fresh reference to apply the MQ seed pin. The retained native controls and the browser test use the standard 640 × 400 synthetic-audio run. The native harness can emit its existing GL 0x500 setup diagnostic.

```sh
bash verification/native/build.sh "$work/reference-fixture"
# Use the reference executable printed by build.sh.
python3 verification/classic/noise-mq/controls.py "$reference" "$work/sampler-controls"
cmp verification/classic/noise-mq/controls.json "$work/sampler-controls/controls.json"
WIDMO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$reference" verification/fixtures/noise-mq-texels.milk
# Use frame 1 from the reference directory in the emitted manifest.
bun verification/native/verify-hq-texels.ts "$texel_capture/1.png" mq
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison noise-mq'
python3 verification/native/batch.py "$pack" "$reference" "$work/replay" \
  --baseline verification/classic/shader-parentheses/corpus.json --select 'Undeclared texture sampler sampler_noise_mq$'
python3 verification/native/closeout.py verification/classic/shader-parentheses/corpus.json "$work/replay"
```

The original batch returns nonzero for the recorded divergences and import errors.
