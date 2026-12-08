# Mindblob 2.0: a product in a compound sum with a literal

_Flexi - mindblob 2.0 [stahlregens glass texture garden mix]_ now matches projectM 4.1.3 on the Apple M4 Pro at all five checkpoints, and passes all 120 consecutive frames. After the [video echo and motion-vector correction](../free-to-feel/RESULTS.md) it failed only at frame 120, with a mean RGB error of 14.5.

Its warp shader updates the image's green channel with `ret.y += (ret.y - GetBlur3(my_uv).y)*0.1 + 0.03`. projectM rounds that product before adding it. Widmo already rounded a product added on its own, as in `ret.x += (…)*.1`, but not one followed by a literal, so Metal fused it into the sum. The fused value moved a pixel by one green level at frame 32, and the shader's feedback grew such differences from frame 73. Widmo now rounds the product in a compound sum that also adds a literal.

Replaying the 26 importable originals whose shaders change gained one checkpoint and lost none:

- across the corpus, byte-identical checkpoints rose from 721 to 723;
- mean RGB error over the corpus fell from 0.18185 to 0.17600.

The ledger now records **527 matches, 14 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 120 of mindblob 2.0: projectM, Widmo before and Widmo after, with the pixels that differ](frame-120.png)

_Frame 120. Top: projectM, Widmo before the change, Widmo after it. Bottom: the pixels that differ from projectM, in grey by 1 to 3 levels and in red by more. Before: 245,127 pixels, 173,134 of them by more than 3 levels, mean error 14.5. After: 157,703, none by more than 3 levels, mean error 0.37._

## Where the frames diverged

The preset needs MilkDrop's texture pack: its composite mixes `sampler_rand00` and `sampler_rand01`. Without the textures every pixel differs. With them, about 158,000 pixels differ by one level at every frame, and from frame 76 the error grows.

A copy whose composite shows the feedback image's texels found where the growth starts. It matched projectM byte for byte at every frame up to 72, except for one pixel at frame 32. From frame 73 it differed at a few pixels, then at more each frame, reaching 157,259 by frame 120. [Frame trace](trace.json)

| Frame | Pixel      | Widmo green | projectM green |
| ----: | ---------- | ----------: | -------------: |
|    32 | (554, 354) |         254 |            253 |
|    73 | (342, 222) |          47 |             46 |

Every early difference was one green level. The warp shader computes green in its third block:

```hlsl
my_uv = float2(-dy,dx)*0.045;
…
my_uv += uv - float2(dx,dy)*0.03;
ret.y = tex2D(sampler_fw_main, my_uv).y;
ret.y += (ret.y - GetBlur3(my_uv).y)*0.1 + 0.03;
```

Widmo emitted the last line without a barrier on the product. Two builds were each replayed against the same projectM capture of the copy:

- Rounding `float2(-dy,dx)*0.045` changed nothing: the first difference stayed at frame 32.
- Rounding `(ret.y - GetBlur3(my_uv).y)*0.1` before adding it moved the first difference to frame 106. Over 120 frames, 10 pixels then differed instead of 1,831,535.

## Production change

The translator already rounded a product before adding it to a term that varies. A compound assignment `v += p` counts as such a sum, since it adds `p` to the variable. A product followed by a literal, `v += p + c`, did not count, because that rule exempts a product added only to a constant. projectM rounds it in a compound sum too.

The translator now keeps a varying product that a literal follows, at the width of the whole expression, and rounds it when the expression is the right side of `+=` or `-=`. The literal is then added as before. An ordinary assignment `c = p + 0.25` still fuses, as projectM does. [Translator](../../../packages/widmo/src/milk-shader.ts) · [Expression widths](../../../packages/widmo/src/shader-width.ts)

The unit test for products in sums now covers:

- `v += g.x*uv.y + 0.03`;
- `v -= g*texsize.zw - 0.5`.

It failed before the change.

## Regression fixture

The [fixture](../../fixtures/compound-product-literal.milk) seeds the image with a thick waveform for eight frames. Its warp shader then repeats the measured statement, displaced by the green blur's gradient. With the change, it matches projectM byte for byte at all 120 frames. With the rule disabled it still matches at frame 1, but differs at 1,198 pixels at frame 30 and at 76,731 at frame 120, with a mean error of 2.2. The comparison requires byte identity. [Fixture measurements](fixture-metrics.json)

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Emitting every importable original's shaders with and without the rule found 26 whose shaders change. All are Flexi presets or remixes of them, plus _martin - no religion_ and _blarfff [Zebra puke mash-up by Stahlregen]_. The 26 were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. [Replayed originals](affected.json)

| Measure                                                    |  Before |   After |
| ---------------------------------------------------------- | ------: | ------: |
| Originals matching at all five checkpoints                 |     526 |     527 |
| Passing checkpoints gained or lost                         |       — |  +1, −0 |
| Byte-identical checkpoints of all 541 importable originals |     721 |     723 |
| Mean RGB error over all 2,705 checkpoints                  | 0.18185 | 0.17600 |
| Mean RGB error over the 130 replayed checkpoints           | 0.20222 | 0.08042 |

_mindblob 2.0 [stahlregens glass texture garden mix]_ gained frame 120, where its error fell from 14.5 to 0.37. _Flexi - mindblob 2.0_ became byte-identical at frame 120. _Flexi - predator-prey-spirals [geiss' laplacian finish]_ fell from 0.84 to 0.43 at frame 120.

Mean RGB error fell at 38 checkpoints and rose at 11, by at most 0.0014, at frame 120 of _Flexi + fiShbRaiN - witchcraft [complex terraforming - fiddling twists in the fabric of space]_. Two checkpoints became byte-identical and none lost byte identity.

## What remains

- In the texel copy, 10 pixels still differ, from frame 106.
- The original's composite leaves about 158,000 pixels one level off at every frame. That is a mean error of 0.37, within the tolerance. With only one image installed, both random samplers sample `cells.jpg` on both sides, so the residue may come from how the image is decoded or how the identical operands are mixed. This round did not trace it.
- Frames 6 and 10 each have about 110 pixels more than 3 levels off.
- Fourteen originals still diverge. None fails at a single checkpoint: three first fail at frame 30, six at frame 60 and five at frame 90.

## Next difference

_ORB - Quicksand_ was traced next. Its divergence comes from the reference GPU's [smooth-line coverage at high motion-vector alpha](../quicksand-line-tails/RESULTS.md), which the ledger records as a precision limit.

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/free-to-feel/corpus.json --select …
python3 verification/native/closeout.py verification/classic/free-to-feel/corpus.json "$BATCH"
```
