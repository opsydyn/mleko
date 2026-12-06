# Ouboros and the dot ties

Frame 7 of *Stahlregen + Geiss + Martin - Ouboros (Metal Finish 2)* now matches projectM 4.1.3 byte for byte on the Apple M4 Pro, and the first seven frames all match. One of its custom-wave dots lay exactly on a 1/256-pixel tie at a column boundary. projectM rounded the tie up, and Widmo rounded it to even and drew the dot one column to the left. Widmo now snaps classic and custom-wave dots by the rule measured on the reference GPU. A sweep of dots placed on and around ties shows the rule's limit: it predicts every row, but within one float32 ulp of a tie projectM's column depends on screen position in a way no formula tried here reproduces. Custom waves now also smooth thin lines and dots in projectM's order. Replaying the 196 importable originals whose wave geometry changes gained no checkpoints and lost none, and byte-identical checkpoints rose from 457 to 462. The ledger still records **518 matches, 23 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frame diverged

After the [scaled-cosine correction](../ouboros-scaled-cosine/RESULTS.md), frame 7 of *Ouboros* differed from projectM at 2 pixels. A copy whose composite shows the main image texel for texel differed at the same frame, so the difference was in the image itself. A copy that drew only its waves, as dots, located it in one custom-wave dot. Its window x, computed in float32 as x·320 and then +320, is 292.001953125: exactly half a 1/256-pixel step past column 292. projectM covered column 292 and Widmo covered column 291. [Frame-7 trace](trace.json)

## projectM's rule

A copy of the pinned projectM build printed every smoothed custom-wave vertex and every classic dot copy as a hexadecimal float. Each predicted cell was then checked against projectM's image.

Over 120 frames of the dot copy, the rule Widmo used placed 66,733 of 66,736 isolated custom-wave dots in projectM's cell. All three misses, at frames 7, 21 and 64, were dots on a column tie. Rounding ties up placed all 66,736, and all 33,858 isolated classic dots, each drawn as four copies one pixel apart. No dot in those frames sat on a row tie that crosses a cell boundary. A fixture with dots exactly on column and row ties then showed that a row tie rounds the other way, toward the top of the image.

A sweep preset then placed dots at 1/512 pixel past a boundary plus small offsets of a few float32 ulps, first in x and then in y. Over 120 frames it gave 54,324 isolated dots. The table counts the dots whose column or row each model predicts.

| Model | Columns | Rows |
| --- | ---: | ---: |
| x·w/2, then +w/2, each rounded to float32; ties up | 53,988 | 54,264 |
| The same, ties to even | 47,196 | 54,192 |
| x·w/2 + w/2 rounded once; ties up | 53,532 | 54,276 |
| Exact value; ties up | 51,240 | 54,276 |
| (x + 1)·w/2; ties up | 53,172 | 54,240 |
| y·h/2 + h/2 rounded once, counted from the top; ties down | — | **54,324** |

*Of 54,324 isolated sweep dots. w and h are the image width and height; rows are counted from the top in the last line.*

Every column the best model misses lies on a float32 tie or one ulp below it. Dots with the same exact offset from the tie split by position: at 0.75 ulp below a tie between 256 and 512 pixels, columns up to 476 rounded down and columns from 481 rounded up. A slightly larger viewport scale would explain that pattern, but no single scale fits all the dots: the bounds they set contradict each other. The rule therefore stops at the best measured model for columns.

## Production change

The vertex shader now places each classic or custom-wave dot as follows. Its column comes from x scaled by half the width and then biased by it, each step rounded to float32, snapped to 1/256 pixel with a tie rounded up. A barrier between the two steps keeps Metal from fusing them; without it, odd sweep frames differed at 44 to 56 pixels instead of 20 to 24. Its row comes from one rounding of y scaled and biased from the top, snapped with a tie rounded down. Rendered by Widmo, the sweep differed from projectM at 45,552 pixels over 120 frames before the change and at 3,360 after it. [Wave geometry](../../../packages/widmo/src/legacy-gpu.ts)

Custom waves drawn as dots or thin lines now compute their smoothed midpoints in projectM's `SmoothWave` order, as thick lines already did. That order reproduced all 326,160 midpoint coordinates in the dumps, while the order thin lines and dots used before reproduced 197,457.

A unit test checks the emitted snapping for custom and classic dots and that lines keep their own rules. A second checks that custom dots, thin lines and thick lines all use the `SmoothWave` order and classic waves do not.

## Regression fixture

The [fixture](../../fixtures/dot-ties.milk) draws four custom-wave dots: one half a 1/256-pixel step past a column boundary, one past a row boundary and two past both. Before the change, 20 pixels differed from projectM at each of frames 1, 30, 60, 90 and 120. Mean RGB error was 0.005 and 0.008% of pixels changed, within the usual tolerances, so the comparison requires every RGB byte to equal projectM’s. With the change, all 120 frames match exactly. [Fixture measurements](fixture-metrics.json)

The first version of the fixture placed its column tie at 162. There, projectM put the wave's smoothed midpoint, one float32 ulp below the tie, in the column to the right, as the sweep's unexplained columns do. The fixture keeps to ties the rule reproduces, and the sweep measures the rest.

![Fixture dots at frame 30, zoomed: before and after the change](fixture-differences.png)

*Frame 30 of the fixture, 8 × 8 pixels around each dot. Grey marks a pixel lit in both images; orange marks a pixel whose RGB bytes differ from projectM’s. Top: before the change. Bottom: after it. projectM's composite spreads each one-pixel dot over a 2 × 2 block.*

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The change affects the 198 originals with classic dots outside mode 4 or a custom wave that is not drawn as a thick line. The 196 that import were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. The other two still fail to import. Measurements changed for 73 originals. No outcome changed, and no checkpoint changed between passing and failing. [Replayed originals](affected.json)

| Measure | Before | After |
| --- | ---: | ---: |
| Byte-identical checkpoints of the 196 replayed originals | 138 | 143 |
| Byte-identical checkpoints of all 541 importable originals | 457 | 462 |
| Mean RGB error over all 2,705 checkpoints | 0.2848 | 0.2841 |

*Geiss - Confetti (Kaleidoscope Mix)* became byte-identical at frame 1, and its frame-30 error fell from 0.66 to 0.0017. *Geiss - Cosmic Dust 2* and *Rocke - Cold Love (Tei Zwaa)* became byte-identical at frame 30, *Zylot & Idiot - Face BDRV et AL rmx ketama mix* at frame 120, and *Zylot - In death there is life (Geiss Layered Mix)* at frames 90 and 120. The error of *martin - moonlight splash*, whose custom wave draws dots, fell at frames 30 to 120 from between 0.06 and 0.36 to at most 0.005. *Aderrasi - Contortion (Escher's Tunnel Mix)* lost byte identity at frame 60, where one classic dot moved and the error rose from 0 to 0.0003. It still matches at all five checkpoints.

Of the 980 replayed checkpoints, mean RGB error fell at 154 and was unchanged at 803. It rose at 23, none by more than 0.0007. Twenty-one of those rises are in 18 originals that still match at all five checkpoints. The other two are at frames 60 and 90 of *yin - 300 - Daydreamer*, which still diverges, where the error was already 1.99 and 2.48.

## Remaining differences

The dot copy of *Ouboros* still differs at 4 pixels at each of frames 48, 52 and 111. Each is a classic dot that projectM placed within 0.024 of a 1/256-pixel step of a tie, for example 274.9981 pixels from the top at frame 111. Widmo's classic waveform vertex differs from projectM's by a few float32 ulps there, so the dot snaps to the other row. Applied to projectM's own classic positions, the rule matches every isolated dot, so these differences come from the waveform arithmetic, not from the snapping.

## Next difference

Over 120 consecutive frames, *Ouboros* still passes 91 and first fails at frame 37. Frames 1 to 7 and 87 now match byte for byte. Frame 8 differs at 7 pixels, and the count grows to 214 by frame 12. [Ouboros over 120 frames](trace.json) The [product-sum correction](../ouboros-product-sums/RESULTS.md) traced frame 8 to a product that Metal fused into a sample coordinate, and *Ouboros* then matched through frame 47.

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison (dot-ties|custom-dot-cells)'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
WIDMO_CAPTURE_ONLY=1 WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/dot-ties.milk
```

To replay the originals, pass each name in [affected.json](affected.json) that does not record an import error to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 -c 'import json, re, sys; sys.stdout.write("".join("--select\0^" + re.escape(r["name"]) + "$\0" for r in json.load(open(sys.argv[1])) if r["was"] != "import-error"))' \
  verification/classic/ouboros-dot-ties/affected.json |
  xargs -0 python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/ouboros-scaled-cosine/corpus.json
python3 verification/native/closeout.py verification/classic/ouboros-scaled-cosine/corpus.json "$BATCH"
```
