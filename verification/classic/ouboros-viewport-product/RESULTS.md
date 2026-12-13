# Ouboros and the viewport product

Over 120 consecutive frames, *Stahlregen + Geiss + Martin - Ouboros (Metal Finish 2)* now matches projectM 4.1.3 on the Apple M4 Pro byte for byte at every frame. Before, it matched at 116 and differed at 104 pixels. At frame 12 a classic waveform dot lay just past a row tie, and projectM drew it one row lower than Mleko. The GPU's viewport transform does not round its multiplication to the nearest float32: it adds its rounding bit before it normalises the product. Mleko now computes each dot's window coordinate with that product, on both axes. The rule reproduces every dot of three sets, 914,038 in all, including the 336 columns the [dot-tie results](../ouboros-dot-ties/RESULTS.md) left unexplained. Replaying the 196 importable originals of the dot cohort gained no checkpoints and lost none. Mean RGB error fell at 19 checkpoints and rose at none, byte-identical checkpoints rose from 492 to 493, and mean RGB error over the corpus fell from 0.22811 to 0.22805. The ledger still records **522 matches, 19 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frame diverged

After the [classic-circle correction](../ouboros-classic-circle/RESULTS.md), frame 12 of *Ouboros* differed from projectM at 4 pixels in columns 169 and 170. A smoothed classic waveform point at buffer y 0.92499030 has the exact window y 384.99806 from the top, which is 0.0032 of a 1/256-pixel step past the tie under row 385. The cell rule put the dot and its copies in rows 384 and 385. projectM drew them in rows 385 and 386. Frames 13 to 15 differed at 37, 54 and 9 pixels as the feedback carried the dot on. [Frame-12 trace](trace.json)

The classic-circle results recorded a second such dot, at frame 98 of their fixture, which the rule put one row too low. No formula tried then reproduced both.

## The sweep

A preset of four custom waves drew 453 dots each for 120 frames on a black image. Every dot lay between 0.0115 of a 1/256-pixel step before a row tie and 0.0133 after it, at 393 row boundaries from the top of the image to the bottom. A copy of the pinned projectM build wrote each vertex as hexadecimal floats, and the row projectM lit was read from its frame for the 425,314 dots with no neighbour within two rows. Their y coordinates take 8,300 distinct float32 values.

No y value was drawn in both rows, at any column or frame. projectM's row is a function of the float32 y alone, so the earlier impression that it depends on screen position came from the arithmetic, not from the rasterizer.

## projectM's rule

With `c` the clip coordinate and `h` half the viewport height, each model below computes a window value `w` and takes the cell `ceil(floor(w·256 + 0.5)/256) − 1`.

| Model of the window value | y values wrong, of 8,300 |
| --- | ---: |
| `f32(c·h + h)` in one rounding, counted from the top, ties to the upper row (the rule before) | 388 |
| `f32(c·h + h)` in one rounding, counted from the bottom | 174 |
| The exact value on a fixed-point grid: 335 grids from 2⁻¹² to 2⁻³⁰ with five rounding modes | 174 or more |
| `f32(f32(c·h) + h)`, counted from the bottom | 82 |
| The same, with the product rounded up only from ¾ of an ulp | 15 |
| `f32(P + h)`, counted from the bottom, with `P` the product rounded before it is normalised | 0 |

All 82 misses of the two-step form were values where rounding the product `c·h` up or down changes the row. There are 415 such values. Sorting them by the bits the product drops showed the pattern:

| Product of the two mantissas | Fraction of an ulp dropped | Rounded up | Rounded down |
| --- | --- | ---: | ---: |
| Stays in its binade | below ½ | 0 | 32 |
| Stays in its binade | exactly ½ | 3 | 0 |
| Stays in its binade | ½ to ¾ | 12 | 0 |
| Stays in its binade | ¾ and above | 21 | 0 |
| Carries into the next binade | below ½ | 0 | 170 |
| Carries into the next binade | exactly ½ | 0 | 11 |
| Carries into the next binade | ½ to ¾ | 0 | 76 |
| Carries into the next binade | ¾ and above | 90 | 0 |

*Rounding is of the product's magnitude. Positive and negative coordinates behave alike.*

The multiplier adds half an ulp of the binade the product has before it is normalised, and then truncates. Two mantissas in [1, 2) give a product in [1, 4). When it stays below 2, the addend is half an ulp of the result and a tie rounds away from zero. When it carries to 2 or above, the result's ulp is twice as large, the same addend is a quarter of it, and the product rounds up only from ¾.

The rule that follows is the same on both axes: the window coordinate is `f32(P + h)`, counted from the left for columns and from the bottom for rows, and a tie on the 1/256-pixel grid rounds up.

| Dots | Of | Wrong before | Wrong with the rule |
| --- | ---: | ---: | ---: |
| Row sweep, distinct y values | 8,300 | 388 | 0 |
| Earlier sweep, columns | 54,324 | 336 | 0 |
| Earlier sweep, rows | 54,324 | 0 | 0 |
| Fixture, pixels over 120 frames of 3,620 dots | 434,400 dots | 76,621 | 0 |

*The earlier sweep is the dot-tie results' 54,324 dots on and around ties. Its 336 column misses were the limit those results accepted. The fixture's dots were captured after the rule was fitted, and half of them lie at column ties.*

Among the classic dots of *Ouboros* and of the classic-circle fixture, 57,480 each over 120 frames, the rule moves one dot of *Ouboros*, at frame 12, and two of the fixture: one at frame 98 and one outside the image. Both visible dots move to projectM's row.

## Production change

Classic and custom-wave dots now snap through one rule on both axes. A shader function computes the viewport product from the two operands' bits in integer arithmetic: the 48-bit product of the mantissas in two 24-bit limbs, plus the rounding bit, shifted by 23 or 24 places as it carries. Integer steps leave Metal nothing to fuse or reorder, so the barrier the column rule needed is gone. Zero and values outside the normal float range keep the plain product. Lines keep their own tie rules. [Wave geometry](../../../packages/mleko/src/legacy-gpu.ts)

The rule describes the Apple GPU that renders the reference. Mleko places each dot at the centre of the resulting cell, so its own output does not depend on the GPU it runs on.

A unit test runs the emitted shader function as JavaScript, which is sound because every step is an integer operation. It requires the measured projectM cell for eight sweep dots that rounding to nearest places in another cell, four in columns and four in rows. It pins a tie and a ¾ case on each side of the carry. A property test compares the function with exact integer arithmetic on 20,000 random pairs of a coordinate and a viewport half-size. Another test pins the emitted snap and checks that line stages do not receive it. Each of 18 targeted mutations fails these tests, such as moving or dropping the rounding bit, ignoring the carry, dropping a limb's carry, the plain product on either axis, a tie rounded down and rows counted from the top.

## Regression fixture

The [fixture](../../fixtures/dot-viewport-rounding.milk) draws four custom waves of 453 dots each on a black image. Two place every dot within a few float32 steps of a row tie, as the sweep did, and two do the same at column ties. Before the change, every one of its 120 frames differed from projectM, at between 140 and 1,201 pixels and 76,621 in all. Mean RGB error at the five checkpoints was at most 0.84 and at most 0.33% of pixels changed, within the usual tolerances, so the comparison requires every RGB byte to equal projectM's. With the change, all 120 frames match exactly. [Fixture measurements](fixture-metrics.json)

![Fixture pixels differing from projectM at frame 90: before and after the change](fixture-differences.png)

*Frame 90 of the fixture. Grey marks a dot; orange marks a pixel whose RGB bytes differ from projectM's, drawn three pixels wide. Top: before the change. Bottom: after it.*

The [classic-circle fixture](../../fixtures/classic-circle-precision.milk) differed at frames 98 to 101, at 8 pixels in all. It now matches at all 120 frames too.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The change affects the 175 originals that draw classic or custom-wave dots, of which 173 import. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references within the dot-tie cohort of 196 importable originals. The cohort's other 23 draw only thin custom-wave lines, and all of them measured exactly as before. Measurements changed for 13 originals: three with classic dots, eight with custom-wave dots and two with both. No outcome changed, and no checkpoint changed between passing and failing. [Replayed originals](affected.json)

| Measure | Before | After |
| --- | ---: | ---: |
| Originals matching at all five checkpoints | 522 | 522 |
| Passing checkpoints gained or lost | — | +0, −0 |
| Byte-identical checkpoints of the 196 replayed originals | 158 | 159 |
| Byte-identical checkpoints of all 541 importable originals | 492 | 493 |
| Mean RGB error over all 2,705 checkpoints | 0.22811 | 0.22805 |

Of the 980 replayed checkpoints, mean RGB error fell at 19 and was unchanged at 961. It rose at none. The largest falls are in *Hexcollie, Flexi + Adam - Julian Sploosh*, which draws classic dots: from 0.336 to 0.226 at frame 120 and from 0.250 to 0.203 at frame 90. The other 17 falls are below 0.002. *ORB - Saturns Rings* became byte-identical at frame 120, and no checkpoint lost byte identity.

## Next difference

*Ouboros* now matches projectM byte for byte at all 120 consecutive frames, and so does the copy that draws only its dots. This trace of it is complete. Nineteen originals still diverge. The nearest to matching is *fed - slowfast 1.1*, which fails only at frame 120. The [float-value correction](../slowfast-float-values/RESULTS.md) traces it. [Ouboros over 120 frames](trace.json)

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison dot-viewport-rounding'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
MLEKO_CAPTURE_ONLY=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/dot-viewport-rounding.milk
```

To replay the originals, pass each name in [affected.json](affected.json) that does not record an import error to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 -c 'import json, re, sys; sys.stdout.write("".join("--select\0^" + re.escape(r["name"]) + "$\0" for r in json.load(open(sys.argv[1])) if r["was"] != "import-error"))' \
  verification/classic/ouboros-viewport-product/affected.json |
  xargs -0 python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/ouboros-classic-circle/corpus.json
python3 verification/native/closeout.py verification/classic/ouboros-classic-circle/corpus.json "$BATCH"
```
