# Inferno: a literal folded into the one before it

_ORB - Inferno_ was the last original that failed against projectM 4.1.3 on the Apple M4 Pro, and only at frame 120. Its screen is black until frame 79, when its motion vectors appear, and the [previous round](../inferno-line-plane/RESULTS.md) left 13 pixels of that frame different. Two of them trace to one motion-vector pixel. The other eleven came from the warp shader, whose arithmetic had nothing to show on a black image until then.

The warp samples its image at

```
((uv-0.5)*(0.97 + rad*0.02)) + 0.5 + GetBlur1((uv - 0.5)*0.9 + 0.5)*0.1 - 0.01
```

projectM's compiler folds the two literals, `0.5` and `- 0.01`, into one, and fuses the product with it. Widmo's translation left the `- 0.01` at the end, where Metal added it to the blur term. The two coordinates differed at one pixel in seven.

Widmo's translator now folds the second literal into the first.

**All 552 originals now match projectM at all five checkpoints.** _Inferno_'s error at frame 120 fell from 2.084 to 0.466, and the share of its pixels over the tolerance fell from 4.95% to 0.54%, under the limit of 3%. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 120 of ORB - Inferno: projectM, Widmo and the pixels that differ, before and after](frame-120-differences.png)

_Frame 120 of ORB - Inferno. Left: projectM. Middle: Widmo. Right: pixels that differ, red where Widmo is brighter and blue where it is darker, at full colour from four levels. Top: before, with 131,192 pixels differing. Bottom: after, with 59,959._

## Reading a coordinate out of both renderers

A copy of the preset writes one value of its warp shader as a colour at frame 79, and its composite shows the stored image unchanged. The colour is `floor(frac(v*float3(1,256,65536))*256)/255`, which holds 24 bits of `v`. A second copy writes `v` times 2²⁴, which holds the next 24. Together they give every bit of a float32 between 0 and 1.

Read this way at all 256,000 pixels, every input to the coordinate was equal in the two renderers: the texture coordinate after the noise shift, `rad`, and the blur sample. The coordinate itself differed at 36,347 pixels in x and 35,501 in y.

One thing had to be worked around. projectM's shader translator prints a float literal with about six significant digits, so `16777216.0` reached the GPU as `16777200`. The copies pass that factor in a `q` variable instead.

## The grouping

Write `m` for `uv - 0.5` after the noise shift, `k` for `0.97 + rad*0.02` and `T` for the blur term. An offline search tried every grouping and fusion of the four terms against the values read out of each renderer:

| Renderer      | Coordinate                                |
| ------------- | ----------------------------------------- |
| projectM      | `round(fma(m, k, 0.49) + T)`              |
| Widmo, before | `round(fma(m, k, 0.5) + round(T - 0.01))` |

projectM's `0.49` is the float32 sum of `0.5` and `-0.01`. The formula equals projectM's value at 3,498 of 3,504 sampled pixels. The other six have a `rad` of 1 or more, whose whole part the readout drops.

The blur sample is constant over this frame, so the readout cannot tell whether projectM rounds `T` before adding it.

## Production change

In [shader-width.ts](../../../packages/widmo/src/shader-width.ts), the translator already rounds a varying product together with the literal that follows it, before a term without a literal is added. It now remembers that sum. When a scalar literal follows the term, it folds that literal into the first in float32 and emits the rounded sum plus the term:

```
roundedUvOffset(( m_uv - 0.5 ) * ( 0.97 + m_rad * 0.02 ) + 0.49000000953674316) + roundedTerm2(…)
```

A unit test covers the fold for a literal added and subtracted, a first literal subtracted, and a sum that is a whole number. It also requires that nothing folds without a product before the first literal or without a literal after the term. It fails without the change.

## Fixture

The [fixture](../../fixtures/literal-after-term.milk) is the second readout copy: _ORB - Inferno_ writing the x coordinate times 2²⁴. That shows any float32 step of difference where x is below 0.5. A browser test requires frame 79 to equal [projectM's](fixture/79.png) at every pixel. Without the change it fails at 35,373 pixels.

## The originals it changes

Translating all 552 originals with and without the rule changed the shaders of five, each by this one line:

| Original                              | Form                                         |
| ------------------------------------- | -------------------------------------------- |
| _ORB - Inferno_                       | as above                                     |
| _ORB - Quicksand_                     | as above                                     |
| _ORB - Crysal Storm_                  | as above                                     |
| _ORB - Planetary Alignment Acid Burn_ | `(… + 0.5 + T - 0.5)*0.98 + 0.5`             |
| _ORB - Quicksand Lab_                 | `((… + 0.5 + T - 0.01) - 0.5)*(1 + …) + 0.5` |

The last two forms were read out the same way. With the rule, Widmo's coordinate equals projectM's at all 256,000 pixels in x and in y. Without the rule, x was already equal at every pixel in both. So the rule changes their shader text but not their result on this GPU.

For _Planetary Alignment_'s form the two literals cancel, and projectM's value fits `fma(round(round(m*k) + T), 0.98, 0.5)` at 236,925 of 237,604 interior pixels.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The five were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. [Replayed originals](affected.json)

| Measure                                    |       Before |        After |
| ------------------------------------------ | -----------: | -----------: |
| Originals matching at all five checkpoints |          551 |          552 |
| Visual divergences                         |            1 |            0 |
| Passing checkpoints gained or lost         |            — |       +1, −0 |
| Byte-identical checkpoints                 | 1185 of 2760 | 1185 of 2760 |
| Mean RGB error over all checkpoints        |     0.003095 |     0.002333 |

| _ORB - Inferno_                 |  Before |  After |
| ------------------------------- | ------: | -----: |
| Frame 79, pixels differing      |      13 |      2 |
| Frame 90, pixels differing      |  56,337 |  4,024 |
| Frame 90, mean RGB error        |   0.509 |  0.023 |
| Frame 120, pixels differing     | 131,192 | 59,959 |
| Frame 120, mean RGB error       |   2.084 |  0.466 |
| Frame 120, share over tolerance |   4.95% |  0.54% |

The other four were byte-identical to projectM at all five checkpoints before, and still are. _Quicksand Lab_ and _Planetary Alignment_ call `rand()`, and their frames differ from one replay to the next. _Quicksand Lab_ was black at every checkpoint of the baseline's replay. In this one it has a picture from frame 30 on, and matches it byte for byte.

## What remains

- **_Inferno_'s other pixel.** At frame 79 the stored image still differs at five pixels, around (149, 380), each by one or two levels. They come from the motion-vector pixel at (150, 377) that the previous round left three levels dark. The screen differs at two pixels. The feedback grows them to 59,959 pixels by frame 120.
- **projectM's literals.** Its translator printed `16777216.0` as `16777200`. A preset whose shader has a literal of more than six significant digits may therefore compute with a different number in projectM than in MilkDrop 2. No original was checked for this.
- **The rounding helpers.** _Planetary Alignment_'s old translation rounded the product with `0.5` and later subtracted `0.5`, yet gave the same values as the new one, which adds neither. A model of the old text taken literally differs from the new at 55,903 of 237,604 pixels. So Metal appears to cancel across `roundedUvOffset` there. That is an inference from equal results, not a reading of the compiled code.
- **Whether the blur term is rounded.** Not measurable on a constant blur.
- **The highest error left.** _Goody - Vertigo_ at frame 90, at 1.713, now carries the most error of any original. It passes.

## Next difference

_Goody - Vertigo_ was taken up next. Its one differing blur texel, found in an earlier round, sat on a rounding tie in the first blur's vertical pass. The pass darkens the edges by a coordinate the GPU interpolates across projectM's quad of two triangles; Widmo drew one oversized triangle, whose coordinate differed in its last bit at most columns. Widmo now draws the quad, and _Vertigo_ matches projectM at all 120 frames. [The blur's coordinate across projectM's quad](../vertigo-blur-quad/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/inferno-line-plane/corpus.json --select '/ORB - (Crysal Storm |Inferno|Planetary Alignment Acid Burn|Quicksand Lab|Quicksand)\.milk$'
python3 verification/native/closeout.py verification/classic/inferno-line-plane/corpus.json "$BATCH"
```

For the readout, capture frame 79 of the [fixture](../../fixtures/literal-after-term.milk) in both renderers. For the upper 24 bits, change its `float v = (c.x)*q21;` to `float v = (c.x)*1.0;`. A pixel's value is its red, green and blue bytes read as one 24-bit number, over 2²⁴ for the upper copy and over 2⁴⁸ for the lower.
