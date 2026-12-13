# Ordinary missing images in MilkDrop shaders

| Work receipt | Outcome |
| --- | --- |
| Result | complete |
| Claim | Ten additional originals import and eight match all five checkpoints. |
| Evidence | Native sampler fixture, 50 new checkpoint comparisons and 730 affected prior checkpoints. |
| Remaining uncertainty | Explosion 2 and Explosion 3 diverge from frame 60. Three matches have spatially uniform native references at all five checkpoints. |
| Next | Reconcile simultaneous real 2D and 3D image bindings behind the eight remaining multiple-image import diagnostics. |

## Ordinary replay

The scan covered all 552 original file hashes. Ten newly imported and 146 previously imported originals with changed shader code ran at frames 1, 30, 60, 90 and 120. All 146 prior originals reproduced every recorded metric. Both Forum collaboration variants now match. Explosion 2 and Explosion 3 pass frames 1 and 30 and diverge at 60, 90 and 120. The batch gained 44 passing checkpoints and lost zero. The corpus now records **379 matched, 87 diverged, 86 import failures**. Other rows carry forward their prior measurements. [Corpus](corpus.json) · [Affected originals](targets.json) · [Checkpoint summary](checkpoint-summary.json)

Three of the eight new matches had spatially uniform native reference images at all five checkpoints under the single-image asset catalogue: *fractal remix weed*, *when monopolies were the future* and *bouncing icecubes*. The gradient fixture independently exercises missing-image sampling. Richer asset packs require separate qualification. The eleventh original observed sampling a placeholder, *glass corridor*, still hits the multiple-image diagnostic in its warp stage.

Type checking, lint, formatting, dead-code checks, production build, 418 unit tests and all 81 ordinary browser tests passed. Every affected original completed all five measurements on the local Apple M4 Pro. Native capture retained the reference harness’s pre-readback GL 0x500 diagnostic. Recommendation: merge.

## Native fixture

The [fixture](../../fixtures/missing-image.milk) samples an absent image outside the unit square using linear-clamp, linear-repeat, nearest-clamp and nearest-repeat. It encodes the four sampled alphas into an unsaturated red channel. Horizontal and vertical gradients expose width and height as slopes and their reciprocals as offsets. Green and blue also expose nonzero sampled RGB.

On Apple M4 Pro, projectM 4.1.3 bound the same 1×1 texture through four different units with the requested sampler parameters. The top-left, center and bottom-right RGB pixels were (144, 32, 64), (175, 96, 64) and (207, 159, 64). This is consistent with four opaque-black samples and a size vector of (1, 1, 1, 1). Native Texture.cpp creates the placeholder with GL_RGB. The earlier binding probe printed four zero bytes from its readback buffer. Using those bytes as the shader result failed this regression on the first frame.

Mleko specializes the read in the shader and resolves the size uniform during translation. A fixed-color 1×1 image requires no GPU allocation, fetch or additional binding. This lets a preset sample both a missing image and a real noise texture in the same stage. The existing image lifecycle test exercises loading, sampling and releasing a known JPEG through the normal browser path. Random slots and native built-ins continue through their own paths.

Across five fixture checkpoints, the maximum mean absolute RGB error was below 0.000416 on the 0–255 scale, with zero pixels outside tolerance. [Native bindings](fixture/bindings.txt) · [Five-checkpoint fixture metrics](fixture/metrics.json)

## Conditional blur

Two Forum collaboration presets imported successfully but failed WebGPU shader validation. Both select different blur levels in a branch controlled by colors sampled from the current frame. Implicit texture derivatives require uniform control flow. The blur surfaces only have mip level zero. Explicitly reading that level preserved sampler filtering and allowed both complete shader programs to execute.

## Reproduction

The importer scan uses the pinned preset pack. To rebuild native reference PNGs for the fixture, supply the native executable built by verification/native/build.sh and a scratch output directory:

```sh
MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" MLEKO_CAPTURE_ONLY=1 \
  bun verification/native/corpus.ts "$reference" verification/fixtures/missing-image.milk
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison missing-image'
```

To independently replay the full collection on a qualified GPU:

```sh
python3 verification/native/batch.py "$pack" "$reference" "$output" \
  --baseline verification/classic/loops-and/corpus.json --full
python3 verification/native/closeout.py verification/classic/loops-and/corpus.json "$output"
```
