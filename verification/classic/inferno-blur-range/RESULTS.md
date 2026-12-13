# Inferno: a blur sample's product, rounded before its minimum is added

_ORB - Inferno_ passed against projectM 4.1.3 on the Apple M4 Pro, but carried the most error of any original: 0.466 at frame 120. The [previous round](../inferno-wide-line/RESULTS.md) made frame 79 match and left a difference that starts at frame 80, the first frame whose warp reads a blur that is not black.

The preset keeps its first blur between 0.05 and 1. projectM's `GetBlur1` is `tex2D(sampler_blur1,uv).xyz*_c5.x + _c5.y`, the stored texel times the range's width plus its minimum. On the reference GPU the product is rounded to float32 before the minimum is added. Mleko emitted the same expression, and Metal fused the two into one rounding.

Mleko now keeps the product and the sum apart.

**_Inferno_ now matches projectM byte for byte at all 120 frames.** All 552 originals still match. Byte-identical checkpoints rose from 1191 to 1193 of 2760, and mean RGB error over the corpus fell from 0.001322 to 0.001145. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 120 of ORB - Inferno: projectM, Mleko and the pixels that differ, before and after](frame-120-differences.png)

_Frame 120 of ORB - Inferno. Left: projectM. Middle: Mleko. Right: pixels that differ, grey where up to three levels apart and red where more. Top: before, with 59,959 pixels differing. Bottom: after, with none._

## Where the difference starts

With a warp that only copies its image, frames 79 to 84 matched projectM. With _Inferno_'s warp and a composite that shows the stored image unchanged, 6 pixels of frame 80 differed, each by one level. So the warp was the source.

Copies of the preset then wrote one value of the warp shader as a colour at frame 80, 24 bits at a time, as in the [literal-fold round](../inferno-literal-fold/RESULTS.md):

| Value read out of both renderers | Pixels differing before | After |
| -------------------------------- | ----------------------: | ----: |
| The stored blur texel, red       |                       0 |     0 |
| `GetBlur1(…)`, red               |                  62,525 |     0 |
| The warp's coordinate, x         |                   6,282 |     0 |
| The warp's coordinate, y         |                     123 |     0 |

The texel was equal and the decoded sample was not: 62,172 of the 62,525 were one float32 step apart. The coordinate adds a tenth of the sample, so it differed at fewer. Running each of Mleko's blur stages on projectM's own input for all 120 frames gave projectM's texels at every value of both passes, so the blur texture itself was never different.

## Fused or not

[rounding.ts](rounding.ts) takes the texel [read out of projectM](readout) at each pixel, computes both groupings exactly, and compares them with the sample projectM gave. A fifth copy writes a constant, which shows the 4,888 pixels that something draws over after the warp; 155 more have a black texel. Over the other 250,957:

| Model                                 | Equals projectM | Equals Mleko, before |
| ------------------------------------- | --------------: | -------------------: |
| `round(round(texel*0.95) + 0.05)`     |         250,957 |              189,480 |
| `round(texel*0.95 + 0.05)`, one round |         189,480 |              250,957 |

So projectM's sample is the first at every pixel it could be read at, and Mleko's was the second. `0.95` and `0.05` stand for the float32 values projectM passes: the minimum, and one less it.

With the change, Mleko's sample equals projectM's at all 256,000 pixels. The same holds in the composite shader: a readout of `GetBlur1(uv)` there differed at 57,259 pixels of frame 80 before and at none after.

## Production change

In [legacy-gpu.ts](../../../packages/mleko/src/legacy-gpu.ts), a blur sample whose range has both a width other than one and a minimum other than zero now binds the product to a name and observes its bits before adding the minimum. Ranges from zero, the whole range, and a collapsed range are unchanged. A unit test requires the emitted text for each case and fails without the change.

## Fixture

The [fixture](../../fixtures/blur-range-sample.milk) is _ORB - Inferno_, unchanged. A browser test requires frames 80 and 120 to equal [projectM's](fixture) at every pixel. Without the change it fails at 6 pixels of frame 80.

## Corpus replay

Translating all 552 originals with and without the change altered the shaders of two, and both were replayed at frames 1, 30, 60, 90 and 120. [Replayed originals](affected.json)

| _ORB - Inferno_             | Before | After |
| --------------------------- | -----: | ----: |
| Frame 80, pixels differing  |      6 |     0 |
| Frame 90, pixels differing  |  3,937 |     0 |
| Frame 90, mean RGB error    |  0.023 |     0 |
| Frame 120, pixels differing | 59,959 |     0 |
| Frame 120, mean RGB error   |  0.466 |     0 |

_cope - digital sea_ keeps its first blur between 0.4 and 1. Its checkpoints did not change. Over all 120 frames it differed from projectM at 199 pixels in 69 frames before and at 197 in 68 after, never more than 24 in a frame. Those were not traced.

## What remains

- **The highest error left.** _stahlregen + flexi - what's on a moebius beasts mind_, at 0.283, now carries the most error of any original.
- **The second and third blur.** Their decode gets the same rule. Only _digital sea_'s warp exercises it, and its readouts were not taken.
- **A range from zero.** `texel*width + 0` is left as one expression. No original was found that shows a difference there.
- **Other GPUs.** Whether another GPU's compiler fuses projectM's expression was not measured.

## Next difference

_Flexi + bdrv - what to do [Phat edit]_ was traced next, since the original with more error had already been traced to macOS libm. Its warp holds a coordinate `0.5 + (… - 0.5)*0.99` in a variable. projectM rounds it before anything is added to it, where Metal folded the `0.5` into the next term; and projectM fuses the scaled offset added to it in the second lane only. Mleko's translator now does both, and the original's stored image matches projectM at all 120 frames. [A held coordinate, rounded before its offsets](../phat-held-sum/RESULTS.md)

## Reproduce the comparison

```sh
bun verification/classic/inferno-blur-range/rounding.ts

python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/inferno-wide-line/corpus.json --select '/(ORB - Inferno|cope - digital sea)\.milk$'
python3 verification/native/closeout.py verification/classic/inferno-wide-line/corpus.json "$BATCH"
```

For a readout, start from the [literal-fold fixture](../../fixtures/literal-after-term.milk). Change its `equal(frame,78)` to `equal(frame,79)`, add `float3 bl = GetBlur1((uv - 0.5)*0.9 + 0.5);` before its `float2 c`, and set `float v` to `(bl.x)*1.0` for the upper 24 bits or `(bl.x)*q21` for the lower. For the texel, read `tex2D(sampler_blur1, (uv - 0.5)*0.9 + 0.5).x` the same way. Capture frame 80 in both renderers.

For the blur passes, build the instrumented projectM and run `passes.ts` as the [blur-quad round](../vertigo-blur-quad/RESULTS.md) describes, on _ORB - Inferno_.
