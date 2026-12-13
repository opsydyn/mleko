# Ouboros and the classic circle

Over 120 consecutive frames, *Stahlregen + Geiss + Martin - Ouboros (Metal Finish 2)* now matches projectM 4.1.3 on the Apple M4 Pro byte for byte at 116 frames instead of 84, and differs at 104 pixels instead of 9,017. At frame 48 a classic waveform dot landed two rows from projectM's. Mleko computed the circle waveform's vertices in float64 and smoothed them in a different order, so a vertex differed from projectM's by a few float32 ulps and its dot snapped to another cell. Mleko now computes the waveform filter and the circle in projectM's float32 steps and smooths every classic wave in projectM's order. Its dot positions equal projectM's except where macOS's sine and cosine differ from the correctly rounded ones. Replaying the 530 importable originals that draw a classic waveform gained no checkpoints and lost none. Byte-identical checkpoints rose from 487 to 492, *Ouboros* is now byte-identical at all five, and mean RGB error over the corpus fell from 0.2287 to 0.2281. The ledger still records **522 matches, 19 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

Exact positions also exposed a limit of the dot-cell rule. Within about 0.005 of a 1/256-pixel step past a row tie, projectM's row depends on screen position in a way no formula tried here reproduces. One such dot now differs at frame 12 of *Ouboros*, where the old arithmetic had landed in projectM's row by accident.

## Where the frame diverged

After the [product-sum correction](../ouboros-product-sums/RESULTS.md), frame 48 of *Ouboros* differed from projectM at 22 pixels around (561, 156). projectM drew a classic waveform dot at row 157 and Mleko drew it at row 155. The copy of the original that draws only its waves, as dots, differed at the same dot.

A copy of the pinned projectM build wrote the inputs and outputs of its waveform code as hexadecimal floats for 120 frames: the raw and filtered PCM samples, the circle's vertices and the smoothed vertices. Mleko's vertex formula reproduced 552 of the 28,800 vertices bit for bit. The rest differed by a few float32 ulps, because Mleko computed in float64 and rounded once at the end. [Frame-48 trace](trace.json)

## projectM's arithmetic

The disassembly of the pinned build shows where projectM rounds to float32 and where the compiler fused a multiply and an add. Fitted to the dump, that arithmetic reproduced every filtered sample and, with macOS's own sine and cosine, every vertex.

| Value | Of | Mleko before | projectM's float32 steps |
| --- | ---: | ---: | ---: |
| Filtered PCM samples | 114,960 | — | 114,960 |
| Circle vertices, platform sine and cosine | 28,800 | 552 | 28,800 |
| Circle vertices, correctly rounded sine and cosine | 28,800 | 552 | 28,783 |
| Smoothed midpoint coordinates | 57,360 | 29,150 | 57,360 |

*Values reproduced bit for bit over 120 frames of* Ouboros*. The filtered samples were not compared before the change. Midpoints are recomputed from projectM's own vertices.*

The filter scales the first sample and then computes each later one as one fused multiply-add of the raw sample and the rounded product of the previous output and the smoothing factor. The circle's radius is a fused multiply-add plus the mystery parameter, rounded. Its first 24 vertices blend toward the far end of the waveform with weights that depend only on the vertex index. The angle is one fused multiply-add of the rounded vertex fraction and 6.28 with the rounded product of time and 0.2. Each coordinate is one fused multiply-add of the aspect, the rounded product of the cosine or sine and the radius, and the centre.

macOS computes the sine and cosine together, and 23 of the 57,600 results are the float32 next to the correctly rounded one. Mleko rounds JavaScript's sine and cosine to float32 and does not reproduce those, so 17 vertices in 28,800 still differ.

Classic waves pass through the same `SmoothWave` function as custom waves. Mleko smoothed custom waves in its order already, but used a symmetric form for classic waves, which reproduced about half the midpoints.

## Effect on dot cells

Each smoothed position is drawn as four dots one pixel apart, snapped to cells by the [measured rule](../ouboros-dot-ties/RESULTS.md). The table counts positions equal to projectM's and dots that the rule places in a different cell from projectM's own position.

| Vertices | Midpoints | Positions equal, of 57,480 | Dots in another cell |
| --- | --- | ---: | ---: |
| float64 (before) | symmetric (before) | 955 | 8 |
| float64 | `SmoothWave` order | 1,116 | 8 |
| float32 steps | symmetric | 36,234 | 2 |
| float32 steps | `SmoothWave` order | 57,436 | 0 |

*Over 120 frames of* Ouboros*. The eight dots were at frames 12, 30, 48, 52 (two), 57, 105 and 111.*

Both parts are needed. The fixture's 120 frames and a copy with other wave parameters gave the same result: 57,448 and 57,446 of 57,480 positions equal, and no dot in another cell.

## Production change

The classic waveform filter, the wave centre, the aspect, the time and the mystery parameter are now float32 values, as projectM holds them, for every classic mode. The circle, mode 0, follows projectM's compiled steps, rounding and fusing where it does. The other modes keep their formulas and only read the float32 inputs. [Classic waveform](../../../packages/mleko/src/classic-wave.ts)

JavaScript has no fused multiply-add. The product of two float32 values is exact in float64, so the float64 sum is the exact result rounded once. Rounding that again to float32 goes wrong only when the float64 sum lands exactly halfway between two float32 values and the part it dropped lay to one side. `fma32` recovers the dropped part exactly and uses it to decide the tie. [Fused multiply-add](../../../packages/mleko/src/float32.ts)

Every classic wave now computes its smoothed midpoints in the `SmoothWave` order. [Wave geometry](../../../packages/mleko/src/legacy-gpu.ts)

A unit test draws five frames from projectM's dumped inputs and requires all 240 vertices of each to equal projectM's bit for bit. Four frames come from the fixture and *Ouboros*. The fifth uses wave parameters chosen so that no intermediate value is exact in float32. A property test compares `fma32` with exact integer arithmetic on 20,000 random float32 triples, and a unit test pins two ties that the plain float64 form rounds the wrong way. A third test checks the midpoint order for every classic wave kind. Twenty-two of 23 targeted mutations fail these tests, such as fusing on the other side, rounding in two steps, holding the time or the filter gain in float64 and restoring the symmetric midpoint. The survivor makes the y coordinate's fused step two steps, which is the same value in a landscape viewport, where the x aspect is exactly 1. [Vertex oracle](circle-vertices.json)

## Regression fixture

The [fixture](../../fixtures/classic-circle-precision.milk) draws a classic circle as dots over a feedback image that fades by 0.02 a frame, so a misplaced dot stays visible for 50 frames. Before the change, 27 of its 120 frames differed from projectM, from frame 94 on, and one pixel differed at frame 120. Mean RGB error there was 0.00008, within the usual tolerances, so the comparison requires every RGB byte to equal projectM's. With the change, all five checkpoints match exactly. [Fixture measurements](fixture-metrics.json)

![Fixture dots before and after the change, zoomed](fixture-differences.png)

*Eight by eight pixels around the dots the old arithmetic moved, at frames 94, 100, 107 and 114. Grey marks a pixel lit in both images; orange marks a pixel whose RGB bytes differ from projectM's. Top: before the change. Bottom: after it.*

Frames 98 to 101 still differ, at 8 pixels in all, from the one dot described next.

## The row rule's limit

The cell rule computes the window y once in float32, counted from the top, and sends a 1/256-pixel tie to the upper row. With projectM's own positions, two dots now show where it fails. Offsets below are in 1/256-pixel steps past the tie under a row boundary, computed exactly from projectM's float32 y.

| Dot | Boundary row | Exact offset | Float32 offset | Rule | projectM |
| --- | ---: | ---: | ---: | --- | --- |
| *Ouboros* frame 12, classic midpoint | 385 | 0.0032 | 0 | upper | lower |
| Fixture frame 98, classic midpoint | 118 | 0.0043 | 0.0039 | lower | upper |
| Fixture frame 19, classic midpoint | 316 | 0.0048 | 0.0078 | lower | lower |
| Fixture frame 114, classic midpoint | 218 | 0.0001 | 0 | upper | upper |
| Sweep, custom dots | 377 to 380 | 0.0013 to 0.0021 | 0 | upper | upper |
| Sweep, custom dots | 376 to 380 | 0.0044 to 0.0054 | 0.0078 | lower | lower |
| Sweep, custom dots | 61 to 65 | 0.0050 to 0.0060 | 0.0049 to 0.0059 | lower | lower |

projectM's row flips at an exact offset between 0.0021 and 0.0032 near the bottom of the image and above 0.0043 at row 118. Sixty-four models were tried against the earlier sweep's 54,324 dots and the fixture's 120 frames together: the window y counted from the top or from the bottom; fused, in two rounded steps, as (y + 1)·h/2 or exact; four tie rules; and two cell rules. Eleven fixed thresholds on the exact value were tried too. None reproduced both sets. The rule in use reproduces the whole sweep and misses the one fixture dot. Scaling and biasing from the bottom in two steps reproduces the whole fixture and misses 60 sweep dots. The rule therefore stayed as it was until the [viewport-product correction](../ouboros-viewport-product/RESULTS.md).

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The change affects the 541 originals that draw a classic waveform: those with a non-zero `fWaveAlpha` or per-frame code that sets `wave_a`. The 530 that import were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. The other eleven still fail to import. Measurements changed for 54 originals: 24 that draw the circle, 13 in mode 5, six in mode 7, five in mode 1, four in mode 2 and one each in modes 3 and 4. No outcome changed, and no checkpoint changed between passing and failing. [Replayed originals](affected.json)

| Measure | Before | After |
| --- | ---: | ---: |
| Originals matching at all five checkpoints | 522 | 522 |
| Passing checkpoints gained or lost | — | +0, −0 |
| Byte-identical checkpoints of the 530 replayed originals | 475 | 480 |
| Byte-identical checkpoints of all 541 importable originals | 487 | 492 |
| Mean RGB error over all 2,705 checkpoints | 0.2287 | 0.2281 |

*Ouboros* became byte-identical at frames 60 and 120, so all five of its checkpoints now match exactly. *Aderrasi - Contortion (Escher's Tunnel Mix)* became byte-identical at frames 60, 90 and 120. No checkpoint lost byte identity. The largest fall is at frame 90 of *Geiss - Liquid Beats (janky ripple warp reflecto)*, which still diverges, from 57.66 to 55.26. The error of *Hexcollie, Flexi + Adam - Julian Sploosh* at frame 120 fell from 0.46 to 0.34.

Of the 2,650 replayed checkpoints, mean RGB error fell at 76 and was unchanged at 2,543. It rose at 31. Twenty-nine of those rises are in 20 originals that still match at all five checkpoints, none by more than 0.038; the largest is at frame 60 of *Geiss - Cosmic Dust 2 - Trails 5b*, from 0.03 to 0.07. The other two are in diverging originals: 0.90 at frame 60 of *Liquid Beats*, where the error was already 32.27, and 0.0003 at frame 120 of *fed - slowfast 1.1*.

## Next difference

Over 120 consecutive frames, *Ouboros* now passes all 120 and matches byte for byte at frames 1 to 11 and 16 to 120. It differs at frames 12 to 15, at 4, 37, 54 and 9 pixels. Frame 12 is the first table row above: a classic dot that projectM draws one row lower than the rule predicts, at columns 169 and 170. The dot copy of the original differs only there, at 4 pixels of frame 12. Before the change those frames matched, because Mleko's vertex was a few ulps off and happened to fall on projectM's side of the tie. The [viewport-product correction](../ouboros-viewport-product/RESULTS.md) traces it and finds the rule. [Ouboros over 120 frames](trace.json)

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison classic-circle-precision'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
MLEKO_CAPTURE_ONLY=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/classic-circle-precision.milk
```

To replay the originals, pass each name in [affected.json](affected.json) that does not record an import error to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 -c 'import json, re, sys; sys.stdout.write("".join("--select\0^" + re.escape(r["name"]) + "$\0" for r in json.load(open(sys.argv[1])) if r["was"] != "import-error"))' \
  verification/classic/ouboros-classic-circle/affected.json |
  xargs -0 python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/ouboros-product-sums/corpus.json
python3 verification/native/closeout.py verification/classic/ouboros-product-sums/corpus.json "$BATCH"
```
