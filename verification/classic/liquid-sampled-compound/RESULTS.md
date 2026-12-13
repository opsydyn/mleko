# Liquid circuitry: a product fused into a sampled variable

_shifter - liquid circuitry_ fails from frame 60 against projectM 4.1.3 on the Apple M4 Pro, and no earlier round had traced it. A copy whose composite shows the history first differed at frame 4, in blue only, by one level at four pixels. Its warp begins:

```hlsl
ret.xyz = tex2D(sampler_main, uv_orig).xyz*float3(.97,1,.97) - float3(.03,0,.03);
ret.z += GetBlur1(uv_orig).z*.45;
ret.x += GetBlur1(uv_orig).z*.05 + GetBlur3(uv_orig).z*.05;
ret.z -= ret.x;
```

projectM's compiler fuses the product in `ret.z += GetBlur1(uv_orig).z*.45` into the variable, `fma(b, .45, ret.z)`, because `ret.z` holds a sampled value. Mleko rounded the product first, as projectM does for a variable that holds no sampled value. Mleko now writes a compound sum of a varying product into a scalar lane that holds a sampled value as `v = fma(x, y, v)`.

**Every value of _liquid circuitry_'s warp read at frames 4 and 5 now matches projectM exactly**, and the fixture that keeps it matches byte for byte at all 120 frames instead of differing from frame 4. The original still fails from frame 60, but its error there fell from 0.541 to 0.162. What remains comes from its additive shape, which is drawn after the warp. Replaying the 5 importable originals whose shaders change, with 20 more as a control:

- gained no passing checkpoints and lost none;
- byte-identical checkpoints stayed at 908;
- mean RGB error over the corpus fell from 0.103112 to 0.101988.

The ledger still records **534 matches, 7 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 60 of liquid circuitry: projectM, Mleko and the pixels that differ, before and after](original-frame-60.png)

_Frame 60 of shifter - liquid circuitry. Left: projectM. Middle: Mleko. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 37,061 pixels differing. Bottom: after, with 12,450._

## Measuring the warp

Copies whose warp wrote one value at frame 4 read it exactly: bits 2^-1 to 2^-16 and 2^-17 to 2^-32 of its magnitude, each in the red and green channels through `floor(frac(abs(v)*float3(q27,q28,q28))*256)/255` and the same scaled by 65536, and its sign in a third copy. q27 and q28 hold 1 and 256, so a compiler that folds the scale into the arithmetic cannot change the result. Blue is unusable: something drawn after the warp adds to it in both renderers.

| Value at frame 4                             | Pixels where Mleko differs from projectM |
| -------------------------------------------- | ---------------------------------------: |
| `tex2D(sampler_main, uv_orig).z`, `.x`       |                                     0, 0 |
| `GetBlur1(uv_orig).z`, `GetBlur3(uv_orig).z` |                                     0, 0 |
| the final `ret.x`                            |                                        0 |
| the final `ret.z`                            |                                  249,749 |

From the exact inputs, `fma(b1, .45, fma(t, .97, -.03)) - x` evaluated in float32 matched projectM's final `ret.z` at 255,993 of 256,000 pixels. With the product fused into the variable by hand in Mleko's translation, `ret.z` matched projectM at every pixel, and the history copy's first difference moved to frame 5.

## When projectM fuses

Composites that computed `float z = A; z += B;` and wrote `z`'s exact bits, over 10 frames, showed that the fusion depends on what the variable holds, not on the product:

| `A`               | `B`                   | Pixels where the rounded product differs from projectM |
| ----------------- | --------------------- | -----------------------------------------------------: |
| `tex.z*.97 - .03` | `GetBlur1(uv).z*.45`  |                                                226,482 |
| `tex.z`           | `GetBlur1(uv).z*.45`  |                                                224,050 |
| `tex.z*.97 - .03` | `uv.x*.45`            |                                                387,377 |
| `tex.z*.97 - .03` | `GetBlur1(uv).z*uv.x` |                                                224,679 |
| `uv.y*.97 - .03`  | `GetBlur1(uv).z*.45`  |                                                      0 |
| `uv.y`            | `uv.x*.45`            |                                                      0 |

Where `z` held a sampled value, every product, sampled or not, was fused. Where it held a value computed from `uv` alone, the product stayed rounded, even when it read a texture. With the fused form, each composite differed at 12 pixels over 10 frames, all from frame 5, where the history itself still differs.

## What differs next

With the change, every value of the warp read exactly at frame 5 matches projectM: the samples, both blurs, `ret.x` and `ret.z`. The history copy's first difference, at (242,76) in frame 5, is blue 128 in projectM and 129 in Mleko, and disabling the preset's additive shape removes every difference over 120 frames. What remains in _liquid circuitry_ is drawn by that shape after the warp.

## Fixture

The [fixture](../../fixtures/sampled-compound-product.milk) keeps _liquid circuitry_'s waves, per-frame equations and the first lines of its warp. A fixed blue disc drawn in the warp replaces the additive shape, so the blurs have blue to carry, and its composite shows the history, so every frame compares the warp's feedback. [Fixture measurements](fixture-metrics.json)

| Rule                                    | Frames differing of 120 | Pixels differing | First differing frame |
| --------------------------------------- | ----------------------: | ---------------: | --------------------: |
| Fused into the sampled variable, as now |                       0 |                0 |                     — |
| Product rounded first, as before        |                     117 |          129,821 |                     4 |

The comparison requires byte identity at all five checkpoints.

## Production change

[milk-shader.ts](../../../packages/mleko/src/milk-shader.ts) records which lanes of a top-level local hold a sampled value: an assignment of a value that reads a texture marks them, a compound sum that adds one keeps or adds the mark, and an assignment of anything else clears it. Inside a branch or loop an assignment can only clear the mark. A compound sum or difference of a varying product into a marked scalar lane is written `v = fma(x, y, v)`, with the first factor negated for a difference, when neither factor is itself a sum. A product followed by a literal, as in _Flexi - mindblob 2.0_'s `ret.y += (ret.y - GetBlur3(my_uv).y)*0.1 + 0.03`, keeps its measured rounded form.

The first version fused every product into a sampled variable. Over the 65 originals it changed, it lost 7 byte-identical checkpoints. Fusing a factor that is itself a sum, as in _Flexi - predator-prey-spirals_' `ret += (noise - 0.5)*0.04`, lowered the error of some originals and raised it for others with the same form. Excluding those factors still lost 5, all in vector sums such as `ret += GetBlur1(uv)*0.4` in _Geiss - Reaction Diffusion 2_. Every measurement above was of a scalar lane, so the rule is limited to those, and the unmeasured forms keep the rounded product.

A unit test checks the fused form for a scalar local, a lane of a sampled vector and a difference. It also checks that a variable holding a value from `uv`, one reassigned after a sample, a lane reassigned after a sample, a vector sum and a factor that is a sum keep the product rounded. It fails without the change, and without either limit.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Translating every original with and without the change flagged 25 importable originals. In 20 of them only the path to the noise textures differed, between the two checkouts; 5 have shaders that change. All 25 were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. The 20 measured exactly as before, as did 3 of the 5. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      534 |      534 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |      908 |      908 |
| Mean RGB error over all 2,705 checkpoints                  | 0.103112 | 0.101988 |
| Mean RGB error over the 125 replayed checkpoints           | 0.269078 | 0.244735 |

Mean RGB error fell at 5 checkpoints and rose at none. Besides _liquid circuitry_, _fiShbRaiN + Flexi - witchcraft unleashed_ fell at frame 120, from 0.001387 to 0.001281.

| _liquid circuitry_, frame | Before | After | Pixels differing, before |   After |
| ------------------------: | -----: | ----: | -----------------------: | ------: |
|                        30 |  0.001 | 0.001 |                      128 |      88 |
|                        60 |  0.541 | 0.162 |                   37,061 |  12,450 |
|                        90 |  4.523 | 3.196 |                  185,744 | 159,245 |
|                       120 |  8.888 | 7.552 |                   96,158 |  83,320 |

## What remains

Seven originals still diverge: three first fail at frame 60 and four at frame 90. _liquid circuitry_'s history copy first differs at frame 5, at (242,76), where its additive shape draws over the warp; with the shape disabled, the history matches at every frame. Vector sums into a sampled variable, and products whose factor is itself a sum, keep the rounded product: replaying the broader rule showed that some of them match projectM fused and others do not, and none has been measured.

## Next difference

The additive shape's frame-5 difference was traced next: Mleko filled untextured shapes on its own rows, not projectM's. [Untextured shapes on projectM's rows](../liquid-shape-rows/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/lightning-coordinate-barrier/corpus.json --select …
python3 verification/native/closeout.py verification/classic/lightning-coordinate-barrier/corpus.json "$BATCH"
```
