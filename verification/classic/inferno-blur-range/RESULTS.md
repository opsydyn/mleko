# Inferno: a blur sample's product, rounded before its minimum is added

_ORB - Inferno_ passed against projectM 4.1.3 on the Apple M4 Pro, but carried the most error of any original: 0.466 at frame 120. The [previous round](../inferno-wide-line/RESULTS.md) made frame 79 match and left a difference that starts at frame 80, the first frame whose warp reads a blur that is not black.

The preset keeps its first blur between 0.05 and 1. projectM's `GetBlur1` is `tex2D(sampler_blur1,uv).xyz*_c5.x + _c5.y`, the stored texel times the range's width plus its minimum. On the reference GPU the product is rounded to float32 before the minimum is added. Widmo emitted the same expression, and Metal fused the two into one rounding.

Widmo now keeps the product and the sum apart.

**_Inferno_ now matches projectM byte for byte at all 120 frames.** All 552 originals still match. Byte-identical checkpoints rose from 1191 to 1193 of 2760, and mean RGB error over the corpus fell from 0.001322 to 0.001145. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the difference starts

With a warp that only copies its image, frames 79 to 84 matched projectM. With _Inferno_'s warp and a composite that shows the stored image unchanged, 6 pixels of frame 80 differed, each by one level. So the warp was the source.

Copies of the preset then wrote one value of the warp shader as a colour at frame 80, 24 bits at a time, as in the [literal-fold round](../inferno-literal-fold/RESULTS.md):

| Value read out of both renderers | Pixels differing before | After |
| -------------------------------- | ----------------------: | ----: |
| The stored blur texel, red       |                       0 |     0 |
| `GetBlur1(…)`, red               |                  62,525 |     0 |
| The warp's coordinate, x         |                   6,282 |     0 |
| The warp's coordinate, y         |                     123 |     0 |

The texel was equal and the decoded sample was not: 62,172 of the 62,525 were one float32 step apart. Running each of Widmo's blur stages on projectM's own input for all 120 frames gave projectM's texels at every value of both passes, so the blur texture itself was never different.

## Fused or not

From the texel read out of each pixel, both groupings were computed exactly and compared with the sample each renderer gave, over the 255,845 pixels whose texel was not zero:

| Model                                 | Equals projectM | Equals Widmo, before |
| ------------------------------------- | --------------: | -------------------: |
| `round(round(texel*0.95) + 0.05)`     |         250,957 |              189,480 |
| `round(texel*0.95 + 0.05)`, one round |         189,480 |              250,957 |

The 4,888 pixels neither model fits were not examined. With the change, Widmo's sample equals projectM's at all 256,000 pixels. The same holds in the composite shader: a readout of `GetBlur1(uv)` there differed at 57,259 pixels of frame 80 before and at none after.

## Production change

In [legacy-gpu.ts](../../../packages/widmo/src/legacy-gpu.ts), a blur sample whose range has both a width other than one and a minimum other than zero now binds the product to a name and observes its bits before adding the minimum. Ranges from zero, the whole range, and a collapsed range are unchanged. A unit test requires the emitted text for each case and fails without the change.

## Fixture

The [fixture](../../fixtures/blur-range-sample.milk) is _ORB - Inferno_, unchanged. A browser test requires frames 80 and 120 to equal [projectM's](fixture) at every pixel. Without the change it fails at 6 pixels of frame 80.

## Corpus replay

Translating all 552 originals with and without the change altered the shaders of two, and both were replayed at frames 1, 30, 60, 90 and 120. [Replayed originals](affected.json)

| _ORB - Inferno_           | Before | After |
| ------------------------- | -----: | ----: |
| Frame 90, mean RGB error  |  0.023 |     0 |
| Frame 120, mean RGB error |  0.466 |     0 |

_cope - digital sea_ keeps its first blur between 0.4 and 1. Its checkpoints did not change. Over all 120 frames it differed from projectM at 199 pixels in 69 frames before and at 197 in 68 after, never more than 24 in a frame. Those were not traced.

## What remains

- **The highest error left.** _stahlregen + flexi - what's on a moebius beasts mind_, at 0.283, now carries the most error of any original.
- **The second and third blur.** Their decode gets the same rule. Only _digital sea_'s warp exercises it, and its readouts were not taken.
- **A range from zero.** `texel*width + 0` is left as one expression. No original was found that shows a difference there.
- **Other GPUs.** Whether another GPU's compiler fuses projectM's expression was not measured.
