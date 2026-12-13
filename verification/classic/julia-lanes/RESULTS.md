# Working with infinity: the Julia step's lanes before an offset

_Flexi - working with infinity_ passed against projectM 4.1.3, but after _Goody - Vertigo_ it carried the most error of any passing original: 0.361 at frame 90, with 4,121 pixels more than three levels apart. Its warp samples the first blur around a Julia step, `float2(u² − v², 2uv) + c` with `float2 c = float2(0.4,0.74)`, offset by `float2(1,0)*d` and `float2(0,1)*d`. projectM fuses the product lane with its literal and rounds it before adding `d.y`, but folds `d.x` into the plain lane's literal. Mleko's compiled shader folded the offset into both lanes. Mleko now rounds the product lane alone.

**The stored image of _working with infinity_ now matches projectM at all 120 frames, and its error at frame 90 fell from 0.361 to 0.0001.** Replaying every importable original changed the translation of 9. Four rendered differently, each lower at every checkpoint where it changed, and none lost a byte-identical checkpoint. Byte-identical checkpoints rose from 1126 to 1132, and mean RGB error over the corpus fell from 0.008288 to 0.007835.

The ledger still records **539 matches, 2 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 90 of working with infinity: projectM, Mleko and the pixels that differ, before and after](frame-90-differences.png)

_Frame 90 of Flexi - working with infinity. Left: projectM. Middle: Mleko. Right: pixels that differ, red where Mleko is brighter and blue where it is darker, at full colour from four levels. Top: before, with 122,518 pixels differing, by up to 9 levels. Bottom: after, with 59 differing, each by one level._

## The first difference

The warp's red follows the third blur's gradient. Its green samples the image at the Julia step `my_uv2`, displaced by the first blur's gradient there: `dx = GetBlur1(uv_d + float2(1,0)*d) − GetBlur1(uv_d − float2(1,0)*d)`, `dy` likewise along `float2(0,1)*d`, with `d = texsize.zw*8` and `uv_d = my_uv2`. Its blue takes the larger of two image samples. The composite applies a Möbius transformation and does not feed back.

The output first differed at frame 7, at one composite pixel. A copy whose composite shows the stored image at its texel centres first differed at frame 10, at one pixel in green, and at 3,392 by frame 30. Readouts of the warp at frame 10, each written bit-exactly at two scales, matched projectM at every pixel for `uv_orig`, `my_uv2`, `d` and `dx.y`. `dy.y` differed at 16 pixels, and so did the two blur samples it subtracts. Their coordinates `uv_d ± float2(0,1)*d` differed at 65,543 and 70,321 pixels, each by one unit in the last place.

## The two lanes

From the readouts of `uv_orig`, with `x` and `y` its centred and scaled lanes, each float32 form was compared with the readouts at 27,824 pixels away from the border:

| Coordinate     | Form                            | projectM | Mleko before |
| -------------- | ------------------------------- | -------: | -----------: |
| `my_uv2.y`     | `fma(2x, y, 0.74)`              |   27,824 |       27,824 |
| `uv_d.y + d.y` | `round(fma(2x, y, 0.74)) + d.y` |   27,824 |       20,602 |
| `uv_d.y + d.y` | `fma(2x, y, 0.74 + d.y)`        |   20,602 |       27,824 |
| `uv_d.x + d.x` | `t + round(0.4 + d.x)`          |   27,814 |       27,814 |
| `uv_d.x + d.x` | `round(t + 0.4) + d.x`          |   15,080 |            — |

Here `t = round(x²) − round(y²)`. The subtractions fit the same way. projectM contracts the product lane with its literal into a fused multiply-add when it computes the Julia step, and adds the offset to that rounded result. Its plain lane keeps the literal and the offset together, as a constant. Mleko's shader left the step unrounded, and Metal folded the offset into the literal of both lanes.

Rounding the whole step before the offset fixed `dy.y` but broke `dx.y`, at 50 pixels. The stored image then first differed at frame 9, and at 28,398 pixels by frame 30.

## Production change

In [shader-width.ts](../../../packages/mleko/src/shader-width.ts) and [milk-shader.ts](../../../packages/mleko/src/milk-shader.ts), a vector constructor of numeric literals, and a local holding one, now counts as a literal in a sum. A vector constructor records which of its lanes are varying products, and a sum of one with a literal keeps that record, also through locals. When a value constant over the frame is added to such a sum, only its product lanes are rounded first. A term that varies is still added to the whole rounded sum, as before. Unit tests check both lanes, the varying term, a vector with a term that is not a literal, and a constructor without a product lane. They failed without the change.

## Fixture

The [fixture](../../fixtures/julia-lanes.milk) is _working with infinity_ with its composite showing the stored image at its texel centres. A browser test compares Mleko's frame 30 with [projectM's](fixture/30.png) and requires every pixel to be equal. It passes with the change and fails without it, at 3,392 pixels. [Fixture measurements](fixture-metrics.json)

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. All 541 importable originals were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. The change alters the translation of 9, all Julia or fractal presets by Flexi and friends. Four rendered differently, and five rendered as before. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      539 |      539 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |     1126 |     1132 |
| Mean RGB error over all 2,705 checkpoints                  | 0.008288 | 0.007835 |

| Original                                                | Worst checkpoint before |  After |
| ------------------------------------------------------- | ----------------------: | -----: |
| _Flexi - working with infinity_                         |                   0.361 | 0.0001 |
| _Hexcollie, Flexi + Adam - Julian Sploosh_              |                   0.162 |      0 |
| _Stahlregen + Flexi - gimme color (Bubble Spinner Mix)_ |                  0.0535 | 0.0533 |
| _Flexi - dawn has broken_                               |                  0.0006 |      0 |

_Julian Sploosh_ and _dawn has broken_ became byte-identical at all five checkpoints.

## What remains

_working with infinity_'s composite still differs at a few dozen pixels from frame 7, each by one level, while its stored image matches. The composite computes the Möbius transformation `a/c + μ/(cz + d)` from `q1` to `q8` per pixel and samples the image there.

## Next difference

_stahlregen + flexi - what's on a moebius beasts mind_, the passing original with the next most remaining error after _Goody - Vertigo_, was traced next. Its four bouncing balls part at frame 42 in different directions, because macOS libm, which projectM's evaluator calls, misses the correctly rounded `cos`, `atan2` and `sin` by one unit in the last place at a few arguments, and Chrome does not. [The last bit of macOS libm](../moebius-libm/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/literal-first/corpus.json --full
python3 verification/native/closeout.py verification/classic/literal-first/corpus.json "$BATCH"
```

A warp readout copy adds `q20=above(frame,8.5); q12=1; q13=256; q14=65536;` to the frame equations and ends the warp with `ret = lerp(ret, floor(frac((v)*float3(q12,q13,q14))*256)/255, q20);`, at scales 1 and 256.
