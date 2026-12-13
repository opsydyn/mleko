# Ouboros and the scaled cosine

Frame 4 of *Stahlregen + Geiss + Martin - Ouboros (Metal Finish 2)* now matches projectM 4.1.3 byte for byte on the Apple M4 Pro, and the first six frames all match. Its composite shader computes `.3*cos(uv1*2+1.7)`. projectM rounds the cosine and then multiplies it by 0.3. Chrome's Metal compiler instead folded the literal into its evaluation of the cosine, so the product differed in its last bit at about a quarter of the pixels. Replaying the 38 importable originals whose shaders the change affects gained no checkpoints and lost none, and byte-identical checkpoints rose from 453 to 457. The ledger still records **518 matches, 23 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frame diverged

After the [mirrored-offset correction](../ouboros-mirrored-offset/RESULTS.md), frame 4 of *Ouboros* differed from projectM at one pixel, (47, 231), by one level in each channel. A copy whose composite shows the main image texel for texel matched projectM at frames 1 to 5, so the warp output was exact and the difference came from the composite shader:

```hlsl
float2 uv1 = uv-.5;
…
uv1 = .3*cos(uv1*2+1.7) -2*dz;;
float3 dots = saturate(.03/length(uv1));
ret1 = (-ret1/4) + 6*dots*(-0.08+ret1);
```

Copies whose composite wrote the low bits of one intermediate showed where it began. The colour samples and their differences matched exactly. So did the cosine's argument and the cosine itself. The scaled cosine `.3*cos(uv1*2+1.7)` differed at 62,196 pixels in x and 68,271 in y. Each read-out scale is a power of two, so folding it into a literal cannot change the bits being read. [Composite diagnostics](trace.json)

## projectM's rule

Mleko variants with a barrier that observes the float bits, each in its own composite shader, located the rounding. Rounding the cosine before the scale matched projectM at every pixel. Rounding the product afterwards differed at the same pixels as the unrounded expression, so Metal had already folded 0.3 into the cosine's evaluation. In a shader that also needed the rounded cosine, the unrounded product matched as well, because Metal then evaluated the cosine once.

Further shapes, each in its own shader, set the rule's limits. `cos(a)*.3` behaved like `.3*cos(a)`. Unrounded, `.3*sin(a)`, `uv.yx*cos(a)` and `.3*sqrt(uv1 + 1.7)` all matched projectM. Rounding the cosine in `cos(a) + .3` or `cos(a)/3` instead made them differ at about 60,000 pixels each, so projectM's compiler folds those literals as Chrome's does.

| Expression | Unrounded | Cosine rounded |
| --- | ---: | ---: |
| `.3*cos(a)` | 62,196 / 68,271 | 0 |
| `cos(a)*.3` | 62,196 / 68,271 | 0 |
| `.3*sin(a)` | 0 | 0 |
| `uv.yx*cos(a)` | 0 | 0 |
| `cos(a) + .3` | 0 | 64,617 / 66,626 |
| `cos(a)/3` | 0 | 60,966 / 56,217 |

*Pixels differing from projectM at frame 1, x and y channels, where `a = uv1*2 + 1.7`.*

With the cosine rounded in the original's composite, frames 1 to 6 of *Ouboros* match projectM byte for byte.

## Production change

The translator now observes the float bits of a `cos` call's result when a numeric literal multiplies it, on either side. Other functions, other operators and products with a varying factor keep their emitted form. [Shader widths](../../../packages/mleko/src/shader-width.ts)

A unit test checks the emitted code for a literal on each side and for a three-component cosine, and checks that a sine, a varying factor, a sum, a quotient and a square root stay unobserved. Each of five targeted mutations of the rule fails it: dropping either side, accepting any factor, any function or any operator.

## Regression fixture

The [fixture](../../fixtures/scaled-cosine.milk) writes the low bits of `.3*cos(…)`, of `cos(…)*.3` and of `cos(…) + .3` in its composite shader, each with its own argument so that no cosine is shared. Before the change, 111,835 pixels differed from projectM at each of frames 1, 30, 60, 90 and 120: 62,196 in the first channel and 65,528 in the second. The third matched. Mean RGB error was 0.34 and 0.16% of pixels changed, within the usual tolerances, so the comparison requires every RGB byte to equal projectM’s. With the change, all five checkpoints match exactly. [Fixture measurements](fixture-metrics.json)

![Fixture pixels differing from projectM at frame 30: before and after the change](fixture-differences.png)

*Frame 30 of the fixture. Orange marks a pixel whose RGB bytes differ from projectM’s. Left: before the change. Right: after it.*

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The change affects the translated shaders of 40 originals. The 38 that import were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. The other two still fail to import. Measurements changed for 15 originals. No outcome changed, and no checkpoint changed between passing and failing. [Replayed originals](affected.json)

| Measure | Before | After |
| --- | ---: | ---: |
| Byte-identical checkpoints of the 38 replayed originals | 33 | 37 |
| Byte-identical checkpoints of all 541 importable originals | 453 | 457 |
| Mean RGB error over all 2,705 checkpoints | 0.2848 | 0.2848 |

*martin - gate to moria* became byte-identical at frames 60 and 120, and *martin - satellite view* and *martin - foggy notion* at frame 1. Of the 190 replayed checkpoints, mean RGB error fell at 35 and was unchanged at 148. It rose at 7, none by more than 0.0001. Five of those are in three originals that still match at all five checkpoints. The other two are at frame 30 of *martin - Geiss - Psychotic Roulette* and *martin - mucus cervix*, which still diverge. *Ouboros*’s checkpoints did not change, because frame 4 is not one of them.

## Next difference

Over 120 consecutive frames, *Ouboros* still passes 91 and first fails at frame 37. Frames 1 to 6 and 87 now match byte for byte. Frame 7 differs at 2 pixels and frame 8 at 7, and the count grows to 219 by frame 12. [Ouboros over 120 frames](trace.json) The [dot-tie correction](../ouboros-dot-ties/RESULTS.md) traced frame 7 to one custom-wave dot on a 1/256-pixel tie and made it match.

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison scaled-cosine'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
MLEKO_CAPTURE_ONLY=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/scaled-cosine.milk
```

To replay the originals, pass each name in [affected.json](affected.json) to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 -c 'import json, re, sys; sys.stdout.write("".join("--select\0^" + re.escape(r["name"]) + "$\0" for r in json.load(open(sys.argv[1]))))' \
  verification/classic/ouboros-scaled-cosine/affected.json |
  xargs -0 python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/ouboros-mirrored-offset/corpus.json
python3 verification/native/closeout.py verification/classic/ouboros-mirrored-offset/corpus.json "$BATCH"
```
