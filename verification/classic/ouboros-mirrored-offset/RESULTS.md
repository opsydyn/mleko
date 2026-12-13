# Ouboros and the mirrored sample offset

Frame 3 of *Stahlregen + Geiss + Martin - Ouboros (Metal Finish 2)* now matches projectM 4.1.3 byte for byte on the Apple M4 Pro. Its warp shader mirrors each coordinate as `(uv - 0.5) * float2(-1, -1) + 0.5` and then adds a sub-texel offset. projectM rounds the mirrored coordinate before it adds the offset. Chrome's Metal compiler instead folded the literal 0.5 into the offset, so the coordinate's low bits differed. Over 120 consecutive frames, *Ouboros* now passes 91 frames instead of 56 and first fails at frame 37 instead of 30. A first, broader rule lost 4 checkpoints in the corpus replay, so the rule was narrowed. Replaying the 86 importable originals whose shaders the narrowed rule changes gained 2 checkpoints and lost none. Byte-identical checkpoints rose from 451 to 453. The ledger still records **518 matches, 23 visual divergences and 11 original-byte import failures**, because *Ouboros* still diverges at frame 60. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frames diverged

After the [per-pixel radius and angle correction](../per-pixel-polar/RESULTS.md), the copy of *Ouboros* that shows the main image texel for texel still differed from projectM at frames 3 and 4. Copies that replaced the warp result from frame 2 traced the difference to the brightness samples taken around the mirrored coordinate `uv_echo`. A copy that wrote the low bits of one coordinate showed where it began:

| Coordinate written at frame 3 | Differing pixels |
| --- | ---: |
| `uv.x` | 0 |
| `uv_echo.x` and `uv_echo.y` | 0 |
| `(uv + offset).x` | 0 |
| `(uv_echo + offset).x` | 125,293 |
| `(uv_echo - offset).x` | 125,266 |

Here the offset is `texsize.zw * d.xz`, a fraction of a texel. All but about 400 of the differing pixels lie in the right half of the image, where the mirrored coordinate is at most 0.5. [Frame-3 diagnostics](trace.json)

## projectM's rule

Mleko variants computed the sum with barriers that observe the float bits, so Metal cannot reassociate across them. Rounding `uv_echo` and then adding the offset reproduced projectM at every pixel, for the sum and for the difference. Rounding `1 + offset` and then subtracting `uv` differed at the same 125,293 pixels as Mleko's unrounded result. projectM gave the same output whether the preset wrote the sum through a vector local, inline or through a scalar local.

The first rule rounded every sum whose last operation adds or subtracts a numeric literal, both before a further addition or subtraction and when such a sum is assigned to a local. It made frame 3 exact, but the corpus replay lost frames 30, 60, 90 and 120 of *ORB - Pastel Primer*. That warp shader computes `color = tex2D(sampler_noise_lq, uv2) - 0.5;` and then adds `tex2D(sampler_noise_mq, uv2) - 0.5` to it. Rounding the first difference prevented the two literals from folding together, as they do in projectM.

Controls at every checkpoint wrote the low bits of three sums each. Where both sides end with a literal, rounding the first sum differed at about 62,500 pixels per checkpoint, and the unrounded sum matched. Where the added term is `uv.y`, the rounded and unrounded sums both matched projectM at every pixel, so these controls do not show when rounding is needed. *Ouboros* and the mirrored fixture do. Two further controls show the limits of a local rule. In a shader that repeats the pair `uv.x` and `uv.y` across several sums, both compilers regroup sums depending on the other sums, and no translation reproduced projectM. In another, rounding before a per-pixel product changed nothing, and both translations differed from projectM by the same counts for a reason not traced here. [Literal-folding controls](trace.json)

## Production change

The translator now observes the float bits of a non-integer sum that ends by adding or subtracting a numeric literal, when a term without a trailing literal or a literal of its own is added to or subtracted from it. A top-level local assigned such a sum keeps that property until it is reassigned. The translator observes the local where a later expression adds to it, or where a compound assignment adds a term without a literal. Swizzles of such a value keep the property. Any other assignment to the local clears it, including a masked write, a compound assignment and any assignment inside a nested scope. [Shader widths](../../../packages/mleko/src/shader-width.ts) · [Shader translator](../../../packages/mleko/src/milk-shader.ts)

A unit test checks the emitted code for the mirrored sum inline, through a vector local and its swizzle, through compound scalar assignments and for a four-component local. It also checks fifteen sums that must stay unobserved, including both two-literal forms and each way of clearing a local. Each of six targeted mutations of the rule, such as dropping the check on the added term or the property's survival through a swizzle, fails the test.

## Regression fixtures

The [mirrored fixture](../../fixtures/mirrored-uv-offset.milk) writes the low bits of a mirrored coordinate plus and minus a sub-texel offset while zoom and rotation change. Before the change, between 180,292 and 181,571 pixels differed from projectM at frames 1, 30, 60, 90 and 120, with mean RGB error near 5.8 and between 4.2% and 4.5% of pixels changed. With the change, all five checkpoints match byte for byte. [Fixture measurements](fixture-metrics.json)

The [literal-sum fixture](../../fixtures/literal-sum-order.milk) writes the low bits of an inline sum and a compound sum that each end with a literal before a term without one, and of two noise samples that each subtract 0.5. It matches projectM byte for byte before and after the change. The first rule failed its noise channel at about 62,500 pixels per checkpoint. [Fixture measurements](literal-sum-order-metrics.json)

Both comparisons require every RGB byte to equal projectM's.

![Mirrored fixture pixels differing from projectM at frame 30: before and after the change](fixture-differences.png)

*Frame 30 of the mirrored fixture. Orange marks a pixel whose RGB bytes differ from projectM's. Left: before the change. Right: after it.*

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The narrowed rule changes the translated shaders of 90 originals. The 86 that import were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. The other four still fail to import. Measurements changed for 43 originals. No outcome changed, and no checkpoint changed from passing to failing. *Ouboros* gained frames 30 and 120, where mean RGB error fell from 2.26 to 0.93 and from 2.76 to 0.66. It still fails at frame 60. [Replayed originals](affected.json)

| Measure | Before | After |
| --- | ---: | ---: |
| Byte-identical checkpoints of the 86 replayed originals | 86 | 88 |
| Byte-identical checkpoints of all 541 importable originals | 451 | 453 |
| Mean RGB error over all 2,705 checkpoints | 0.2863 | 0.2848 |

*fiShbRaiN + geiss - witchcraft (Stahl's Mirror Crossfire Mix)*, which uses the same mirrored samples, became byte-identical at frame 30. *martin - gate to moria* became byte-identical at frame 90 and *stahlregen + flexi - what's on a moebius beasts mind* at frame 1. *Flexi - the distant point between* lost byte identity at frame 1. The rule rounds `… - 0.009` there before adding a product, `(1 - x) * 0.014`. Its mean RGB error rose from 0 to 0.0047 at frame 1 and from 0.44 to 0.54 at frame 120, and it still matches at all five checkpoints.

Of the 430 replayed checkpoints, mean RGB error fell at 74 and was unchanged at 286. It rose at 70. Fifty-eight of those rises are in 23 originals that still match at all five checkpoints, none by more than 0.098. The other 12 are in five diverging originals. The largest is 0.13 at frame 120 of *ORB - Inferno*, where the error was already 5.55.

## Next difference

Frame 4 of *Ouboros* now differs from projectM at one pixel, (47, 231), by one level in each channel. Frames 5 and 6 match byte for byte again, and frames 7 and 8 differ at 2 and 7 pixels. [Ouboros over 120 frames](trace.json) The [scaled-cosine correction](../ouboros-scaled-cosine/RESULTS.md) traced it to the composite shader and made frame 4 match.

## Reproduce the comparison

Run these commands from the repository root. The automated regressions require Chrome with hardware WebGPU and use the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison (mirrored-uv-offset|literal-sum-order)'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
MLEKO_CAPTURE_ONLY=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/mirrored-uv-offset.milk verification/fixtures/literal-sum-order.milk
```

To replay the originals, pass each name in [affected.json](affected.json) to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 -c 'import json, re, sys; sys.stdout.write("".join("--select\0^" + re.escape(r["name"]) + "$\0" for r in json.load(open(sys.argv[1]))))' \
  verification/classic/ouboros-mirrored-offset/affected.json |
  xargs -0 python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/per-pixel-polar/corpus.json
python3 verification/native/closeout.py verification/classic/per-pixel-polar/corpus.json "$BATCH"
```
